'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CreditCard,
  Eye,
  Plus,
  Printer,
  Search,
  ShoppingCart,
  Trash2,
  UserCheck,
  UserPlus,
  Ban,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/components/AuthProvider';
import {
  cancelOrRefundSale,
  createParty,
  createSaleAtomic,
  fetchCollection,
  recordSalePayment,
  type Customer,
  type Payment,
  type Product,
  type Sale,
} from '@/lib/businessService';
import { parseFriendlyError } from '@/lib/firestoreErrors';
import {
  formatMoney,
  formatNumber,
  formatShortDate,
  generateId,
  roundMoney,
  todayISO,
} from '@/lib/format';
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
import { SearchableSelect } from '@/components/ui/SearchableSelect';

interface CartLine {
  productId: string;
  qty: string;
  discount: string;
}

function normalizeCustomerName(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

function collapseSpaces(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

function isWalkInName(value: string): boolean {
  const n = normalizeCustomerName(value);
  return n === '' || n === 'walk-in customer' || n === 'walk in customer' || n === 'walk-in';
}

export default function SalesPage() {
  const { activeBusiness, actor, can } = useAuth();
  const currency = activeBusiness?.currency || 'USD';
  const taxRate = activeBusiness?.taxRate ?? 0;

  const [sales, setSales] = useState<Sale[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'cancelled' | 'refunded'>('all');
  const [payFilter, setPayFilter] = useState<'all' | 'paid' | 'partial' | 'unpaid'>('all');

  // Create Sale modal
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [customerInput, setCustomerInput] = useState('');
  const [customerDropdownOpen, setCustomerDropdownOpen] = useState(false);
  const [duplicatePrefix, setDuplicatePrefix] = useState('');
  const [customerFormError, setCustomerFormError] = useState('');
  const prefixInputRef = useRef<HTMLInputElement>(null);
  const [cartLines, setCartLines] = useState<CartLine[]>([]);
  const [orderDiscount, setOrderDiscount] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'card' | 'transfer' | 'credit' | 'mixed'>('cash');
  const [amountPaid, setAmountPaid] = useState('');
  const [saleDate, setSaleDate] = useState(todayISO());
  const [notes, setNotes] = useState('');

  // Sale Detail / Invoice modal
  const [viewingSale, setViewingSale] = useState<Sale | null>(null);

  // Payment modal
  const [payTarget, setPayTarget] = useState<Sale | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'cash' | 'card' | 'transfer' | 'check' | 'other'>('cash');
  const [payNotes, setPayNotes] = useState('');
  const [payKey, setPayKey] = useState('');

  // Cancel / Refund modal
  const [cancelTarget, setCancelTarget] = useState<Sale | null>(null);
  const [cancelMode, setCancelMode] = useState<'cancelled' | 'refunded'>('cancelled');
  const [cancelReason, setCancelReason] = useState('');

  const loadData = useCallback(async () => {
    if (!activeBusiness || !can('sales.view')) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [saleData, prodData, custData, payData] = await Promise.all([
        fetchCollection<Sale>(activeBusiness.id, 'sales', 300, 'createdAt'),
        fetchCollection<Product>(activeBusiness.id, 'products', 400),
        fetchCollection<Customer>(activeBusiness.id, 'customers', 300),
        fetchCollection<Payment>(activeBusiness.id, 'payments', 300, 'createdAt'),
      ]);
      setSales(saleData);
      setProducts(prodData.filter((p) => p.status === 'active'));
      setCustomers(custData);
      setPayments(payData);
    } catch (err) {
      setError(parseFriendlyError(err, 'Failed to load sales records.'));
    } finally {
      setLoading(false);
    }
  }, [activeBusiness, can]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!loading && products.length > 0 && can('sales.create') && typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('new') === '1') {
        openNewSale();
        window.history.replaceState({}, '', '/sales');
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, products.length]);

  function openNewSale() {
    setIdempotencyKey(generateId('idem'));
    setSelectedCustomerId('');
    setCustomerInput('');
    setCustomerDropdownOpen(false);
    setDuplicatePrefix('');
    setCustomerFormError('');
    setCartLines(products[0] ? [{ productId: products[0].id, qty: '1', discount: '0' }] : []);
    setOrderDiscount('0');
    setPaymentMethod('cash');
    setAmountPaid('');
    setSaleDate(todayISO());
    setNotes('');
    setCreateOpen(true);
  }

  const cartPreview = useMemo(() => {
    let subtotal = 0;
    const lineDetails = cartLines.map((line) => {
      const prod = products.find((p) => p.id === line.productId);
      const qty = Math.max(0, Number(line.qty) || 0);
      const discount = Math.max(0, Number(line.discount) || 0);
      const gross = roundMoney((prod?.sellingPrice || 0) * qty);
      const clampedDisc = Math.min(discount, gross);
      const lineTotal = roundMoney(gross - clampedDisc);
      subtotal += lineTotal;
      return { prod, qty, discount: clampedDisc, lineTotal };
    });
    const disc = Math.min(Math.max(0, Number(orderDiscount) || 0), subtotal);
    const taxable = roundMoney(subtotal - disc);
    const tax = roundMoney((taxable * taxRate) / 100);
    const total = roundMoney(taxable + tax);
    return { lineDetails, subtotal: roundMoney(subtotal), disc, tax, total };
  }, [cartLines, products, orderDiscount, taxRate]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  const productOptions = useMemo(
    () =>
      products.map((p) => ({
        value: p.id,
        label: p.name,
        sublabel: `${p.sku} · ${formatNumber(p.stockQty)} ${p.unit} left`,
        meta: formatMoney(p.sellingPrice, currency),
        searchText: `${p.barcode || ''} ${p.category || ''} ${p.variantLabel || ''} ${p.location || ''}`,
      })),
    [products, currency]
  );

  const customerLookup = useMemo(() => {
    const cleaned = collapseSpaces(customerInput);
    const normalized = normalizeCustomerName(cleaned);
    const isWalkIn = isWalkInName(cleaned);

    let suggestionsTotal = 0;
    const suggestions: Customer[] = [];
    if (!normalized) {
      suggestionsTotal = customers.length;
      suggestions.push(...customers.slice(0, 25));
    } else {
      const tokens = normalized.split(' ').filter(Boolean);
      for (let i = 0; i < customers.length; i++) {
        const c = customers[i];
        const haystack = `${normalizeCustomerName(c.name)} ${(c.phone || '').toLowerCase()} ${(c.email || '').toLowerCase()}`;
        if (tokens.every((t) => haystack.includes(t))) {
          suggestionsTotal++;
          if (suggestions.length < 25) {
            suggestions.push(c);
          }
        }
      }
    }

    const exactMatches =
      !selectedCustomerId && !isWalkIn
        ? customers.filter((c) => normalizeCustomerName(c.name) === normalized)
        : [];

    const cleanedPrefix = collapseSpaces(duplicatePrefix);
    const prefixedName = cleanedPrefix && cleaned ? collapseSpaces(`${cleanedPrefix} ${cleaned}`) : '';
    const prefixedConflict =
      prefixedName && exactMatches.length > 0
        ? customers.some((c) => normalizeCustomerName(c.name) === normalizeCustomerName(prefixedName))
        : false;

    const isNewCustomer = !selectedCustomerId && !isWalkIn && exactMatches.length === 0;

    return {
      cleaned,
      isWalkIn,
      suggestions,
      suggestionsTotal,
      exactMatches,
      cleanedPrefix,
      prefixedName,
      prefixedConflict,
      isNewCustomer,
    };
  }, [customers, customerInput, selectedCustomerId, duplicatePrefix]);

  function selectExistingCustomer(customer: Customer) {
    setSelectedCustomerId(customer.id);
    setCustomerInput(customer.name);
    setDuplicatePrefix('');
    setCustomerFormError('');
    setCustomerDropdownOpen(false);
  }

  function applyPrefixedName() {
    if (!customerLookup.prefixedName) return;
    if (customerLookup.prefixedName.length > 140) {
      setCustomerFormError('Combined customer name must be 140 characters or fewer.');
      return;
    }
    if (customerLookup.prefixedConflict) {
      setCustomerFormError(`"${customerLookup.prefixedName}" also already exists. Please use a different prefix.`);
      return;
    }
    setCustomerInput(customerLookup.prefixedName);
    setDuplicatePrefix('');
    setCustomerFormError('');
    setCustomerDropdownOpen(false);
  }

  async function handleCreateSale(e: React.FormEvent) {
    e.preventDefault();
    if (!activeBusiness || !actor) return;
    setError('');
    setNotice('');
    setCustomerFormError('');

    if (cartLines.length === 0) {
      setError('Add at least one product line item.');
      return;
    }

    let resolvedCustomerId = selectedCustomerId || '';
    let resolvedCustomerName = selectedCustomer?.name || 'Walk-in Customer';
    let autoCreatedName = '';

    if (!resolvedCustomerId) {
      if (customerLookup.isWalkIn) {
        resolvedCustomerName = 'Walk-in Customer';
      } else if (customerLookup.exactMatches.length > 0) {
        if (!customerLookup.cleanedPrefix) {
          setCustomerFormError(
            `A customer named "${customerLookup.cleaned}" already exists. Select the existing customer or add a prefix to distinguish this new customer.`
          );
          prefixInputRef.current?.focus();
          return;
        }
        if (customerLookup.prefixedName.length > 140) {
          setCustomerFormError('Combined customer name must be 140 characters or fewer.');
          prefixInputRef.current?.focus();
          return;
        }
        if (customerLookup.prefixedConflict) {
          setCustomerFormError(
            `"${customerLookup.prefixedName}" also already exists. Please choose a different prefix.`
          );
          prefixInputRef.current?.focus();
          return;
        }
        resolvedCustomerName = customerLookup.prefixedName;
      } else {
        if (customerLookup.cleaned.length > 140) {
          setCustomerFormError('Customer name must be 140 characters or fewer.');
          return;
        }
        resolvedCustomerName = customerLookup.cleaned;
      }
    }

    const paidNum =
      paymentMethod === 'credit'
        ? 0
        : amountPaid.trim() === ''
        ? cartPreview.total
        : Number(amountPaid);

    setSaving(true);
    try {
      // Automatically create a new customer record when a non-walk-in name isn't in the DB yet
      if (!resolvedCustomerId && !customerLookup.isWalkIn) {
        const newCustId = await createParty(activeBusiness.id, 'customers', actor, {
          name: resolvedCustomerName,
        });
        resolvedCustomerId = newCustId;
        autoCreatedName = resolvedCustomerName;

        // Bind immediately so a retry after e.g. stock error reuses the newly created customer
        setSelectedCustomerId(newCustId);
        setCustomerInput(resolvedCustomerName);
        setDuplicatePrefix('');
        setCustomers((prev) => [
          ...prev,
          {
            id: newCustId,
            businessId: activeBusiness.id,
            name: resolvedCustomerName,
            totalPurchases: 0,
            totalPaid: 0,
            outstandingBalance: 0,
            status: 'active',
            createdBy: actor.uid,
          } as Customer,
        ]);
      }

      const created = await createSaleAtomic(activeBusiness.id, actor, {
        idempotencyKey,
        customerId: resolvedCustomerId || undefined,
        customerName: resolvedCustomerName,
        lines: cartLines.map((l) => ({
          productId: l.productId,
          qty: Number(l.qty) || 0,
          discount: Number(l.discount) || 0,
        })),
        orderDiscount: Number(orderDiscount) || 0,
        amountPaid: Number.isFinite(paidNum) ? paidNum : 0,
        paymentMethod,
        notes,
        saleDate,
      });
      setCreateOpen(false);
      setNotice(
        autoCreatedName
          ? `Added new customer "${autoCreatedName}" and completed ${created.invoiceNumber}. Stock ledger and financial totals updated atomically.`
          : `Completed ${created.invoiceNumber}. Stock ledger and financial totals updated atomically.`
      );
      setViewingSale(created);
      await loadData();
    } catch (err) {
      setError(parseFriendlyError(err, 'Unable to complete sale.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!activeBusiness || !actor || !payTarget) return;
    setError('');
    setSaving(true);
    try {
      await recordSalePayment(activeBusiness.id, payTarget.id, actor, {
        amount: Number(payAmount) || 0,
        method: payMethod,
        paymentDate: todayISO(),
        notes: payNotes,
        idempotencyKey: payKey,
      });
      setNotice(`Recorded payment on ${payTarget.invoiceNumber}.`);
      setPayTarget(null);
      await loadData();
    } catch (err) {
      setError(parseFriendlyError(err, 'Failed to record payment.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleCancelSale(e: React.FormEvent) {
    e.preventDefault();
    if (!activeBusiness || !actor || !cancelTarget) return;
    setError('');
    setSaving(true);
    try {
      await cancelOrRefundSale(
        activeBusiness.id,
        cancelTarget.id,
        cancelMode,
        cancelReason.trim() || 'No reason provided',
        actor
      );
      setNotice(`${cancelTarget.invoiceNumber} marked as ${cancelMode} and stock restored.`);
      setCancelTarget(null);
      setCancelReason('');
      await loadData();
    } catch (err) {
      setError(parseFriendlyError(err, 'Unable to cancel or refund sale.'));
    } finally {
      setSaving(false);
    }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sales.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (payFilter !== 'all' && s.paymentStatus !== payFilter) return false;
      if (q && !`${s.invoiceNumber} ${s.customerName} ${s.createdByName}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [sales, search, statusFilter, payFilter]);

  const salePayments = useMemo(
    () => (viewingSale ? payments.filter((p) => p.entityType === 'sale' && p.entityId === viewingSale.id) : []),
    [payments, viewingSale]
  );

  return (
    <AppShell>
      {!can('sales.view') ? (
        <AccessDenied permissionLabel="view sales" />
      ) : (
        <>
          <PageHeader
            title="Sales & Orders"
            subtitle="Invoices, atomic stock deductions, partial payments, and controlled cancellations."
            actions={
              can('sales.create') && (
                <button type="button" onClick={openNewSale} className={btnPrimaryClass} disabled={products.length === 0}>
                  <Plus className="h-4 w-4" />
                  New sale
                </button>
              )
            }
          />

          <StatusNotice kind="error" message={error} onDismiss={() => setError('')} />
          <StatusNotice kind="success" message={notice} onDismiss={() => setNotice('')} />

          <div className="mb-5 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#94A3B8]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search invoice #, customer, staff..."
                className={`${inputClass} pl-9`}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={payFilter}
                onChange={(e) => setPayFilter(e.target.value as typeof payFilter)}
                className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#0F172A]"
                aria-label="Filter by payment status"
              >
                <option value="all">All payments</option>
                <option value="paid">Paid</option>
                <option value="partial">Partial</option>
                <option value="unpaid">Unpaid</option>
              </select>

              <div className="flex items-center gap-1 p-1 bg-[#EEF2F6] rounded-lg">
                {(['all', 'completed', 'cancelled', 'refunded'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setStatusFilter(s)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize cursor-pointer ${
                      statusFilter === s ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569]'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {loading ? (
            <TableSkeleton rows={6} cols={6} />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={<ShoppingCart className="h-5 w-5" />}
              title={sales.length === 0 ? 'No sales recorded yet' : 'No matching sales'}
              description={
                products.length === 0
                  ? 'Add products in the catalog before creating your first sale order.'
                  : 'Create a sale to automatically validate stock, generate an invoice, and track revenue.'
              }
              action={
                sales.length === 0 && can('sales.create') && products.length > 0 ? (
                  <button type="button" onClick={openNewSale} className={btnPrimaryClass}>
                    <Plus className="h-4 w-4" />
                    Create first sale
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
                      <th className="py-3 px-4">Invoice</th>
                      <th className="py-3 px-3">Customer</th>
                      <th className="py-3 px-3">Date</th>
                      <th className="py-3 px-3 text-right">Total</th>
                      <th className="py-3 px-3 text-right">Paid</th>
                      <th className="py-3 px-3 text-right">Balance</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {filtered.map((s) => (
                      <tr key={s.id} className="hover:bg-[#F8FAFC]">
                        <td className="py-3 px-4 font-mono text-xs font-medium text-[#0F172A] whitespace-nowrap">
                          {s.invoiceNumber}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-medium text-[#0F172A]">{s.customerName}</div>
                          <div className="text-xs text-[#64748B]">{s.items.length} item(s) · {s.createdByName}</div>
                        </td>
                        <td className="py-3 px-3 text-xs text-[#475569] whitespace-nowrap">
                          {formatShortDate(s.saleDate)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-[#0F172A]">
                          {formatMoney(s.totalAmount, currency)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-700">
                          {formatMoney(s.amountPaid, currency)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#0F172A]">
                          {formatMoney(s.balanceDue, currency)}
                        </td>
                        <td className="py-3 px-3 text-xs whitespace-nowrap capitalize">
                          {s.status !== 'completed' ? (
                            <span className="text-red-700">{s.status}</span>
                          ) : s.paymentStatus === 'paid' ? (
                            <span className="text-emerald-700">Paid</span>
                          ) : s.paymentStatus === 'partial' ? (
                            <span className="text-amber-700">Partial</span>
                          ) : (
                            <span className="text-red-700">Unpaid</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setViewingSale(s)}
                              className="rounded p-1.5 text-[#475569] hover:bg-[#EEF2F6] hover:text-[#0F172A] cursor-pointer"
                              title="View invoice"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </button>
                            {can('sales.create') && s.status === 'completed' && s.balanceDue > 0.009 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPayTarget(s);
                                  setPayAmount(String(s.balanceDue));
                                  setPayMethod('cash');
                                  setPayNotes('');
                                  setPayKey(generateId('sp'));
                                }}
                                className="rounded p-1.5 text-[#1D4ED8] hover:bg-blue-50 cursor-pointer"
                                title="Record payment"
                              >
                                <CreditCard className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {can('sales.cancel') && s.status === 'completed' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCancelTarget(s);
                                  setCancelMode('cancelled');
                                  setCancelReason('');
                                }}
                                className="rounded p-1.5 text-red-700 hover:bg-red-50 cursor-pointer"
                                title="Cancel or refund"
                              >
                                <Ban className="h-3.5 w-3.5" />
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

          {/* Create Sale Modal */}
          <Modal
            open={createOpen}
            onClose={() => setCreateOpen(false)}
            title="New sale order"
            subtitle="Prices, tax, COGS, and stock deductions are recomputed atomically on commit."
            wide
          >
            <form onSubmit={(e) => void handleCreateSale(e)} className="space-y-5">
              <div className="grid sm:grid-cols-3 gap-4 items-start">
                <div className="sm:col-span-2 space-y-2">
                  <label className={labelClass} htmlFor="sale-cust-input">
                    Customer name
                  </label>
                  <div className="relative">
                    <input
                      id="sale-cust-input"
                      type="text"
                      maxLength={140}
                      autoComplete="off"
                      value={customerInput}
                      onFocus={() => setCustomerDropdownOpen(true)}
                      onBlur={() => setCustomerDropdownOpen(false)}
                      onChange={(e) => {
                        setCustomerInput(e.target.value);
                        if (selectedCustomerId) setSelectedCustomerId('');
                        setDuplicatePrefix('');
                        setCustomerFormError('');
                        setCustomerDropdownOpen(true);
                      }}
                      placeholder="Leave blank for Walk-in Customer, or type a name"
                      className={inputClass}
                    />
                    {selectedCustomer && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCustomerId('');
                          setCustomerInput('');
                          setDuplicatePrefix('');
                          setCustomerFormError('');
                        }}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-medium text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                      >
                        Change
                      </button>
                    )}

                    {customerDropdownOpen && !selectedCustomerId && customerLookup.suggestions.length > 0 && (
                      <div className="absolute z-20 mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white shadow-lg overflow-hidden max-h-52 overflow-y-auto">
                        <div className="px-3 py-1.5 text-[11px] font-medium text-[#64748B] bg-[#F8FAFC] border-b border-[#F1F5F9]">
                          Existing customers
                        </div>
                        {customerLookup.suggestions.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              selectExistingCustomer(c);
                            }}
                            className="w-full px-3 py-2 text-left text-sm hover:bg-[#F8FAFC] flex items-center justify-between gap-3 cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="font-medium text-[#0F172A] truncate">{c.name}</div>
                              {(c.phone || c.email) && (
                                <div className="text-xs text-[#64748B] truncate">
                                  {[c.phone, c.email].filter(Boolean).join(' · ')}
                                </div>
                              )}
                            </div>
                            {c.outstandingBalance > 0 && (
                              <span className="text-xs font-mono tabular-nums text-amber-700 whitespace-nowrap">
                                Owes {formatMoney(c.outstandingBalance, currency)}
                              </span>
                            )}
                          </button>
                        ))}
                        {customerLookup.suggestionsTotal > customerLookup.suggestions.length && (
                          <div className="px-3 py-1.5 text-[11px] text-[#64748B] bg-[#F8FAFC] border-t border-[#F1F5F9]">
                            Showing top {customerLookup.suggestions.length} of {customerLookup.suggestionsTotal.toLocaleString()} matches — keep typing to narrow results
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Live customer status & duplicate-name prefix prompt */}
                  {selectedCustomer ? (
                    <div className="flex items-center gap-1.5 text-xs text-emerald-700">
                      <UserCheck className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        Linked to existing customer <span className="font-medium">{selectedCustomer.name}</span>
                        {selectedCustomer.outstandingBalance > 0
                          ? ` · Balance due: ${formatMoney(selectedCustomer.outstandingBalance, currency)}`
                          : ''}
                      </span>
                    </div>
                  ) : customerLookup.isWalkIn ? (
                    <div className="text-xs text-[#64748B]">
                      Recorded as an anonymous Walk-in Customer (no customer profile created).
                    </div>
                  ) : customerLookup.isNewCustomer ? (
                    <div className="flex items-center gap-1.5 text-xs text-[#1D4ED8]">
                      <UserPlus className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        New customer — <span className="font-medium">&ldquo;{customerLookup.cleaned}&rdquo;</span> will be added to your directory on checkout.
                      </span>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 space-y-2.5 text-xs">
                      <div className="flex items-start gap-2 text-amber-900">
                        <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                        <div className="space-y-1 flex-1 min-w-0">
                          <div className="font-semibold">
                            Customer &ldquo;{customerLookup.cleaned}&rdquo; already exists
                          </div>
                          <p className="text-amber-800">
                            Select the existing record if it&apos;s the same person, or add a prefix below to register a different customer with the same name.
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {customerLookup.exactMatches.map((match) => (
                          <button
                            key={match.id}
                            type="button"
                            onClick={() => selectExistingCustomer(match)}
                            className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-amber-100/60 cursor-pointer"
                          >
                            <UserCheck className="h-3.5 w-3.5 text-emerald-700" />
                            Use existing: {match.name}
                            {match.phone ? ` (${match.phone})` : match.email ? ` (${match.email})` : ''}
                          </button>
                        ))}
                      </div>

                      <div className="border-t border-amber-200 pt-2.5 space-y-1.5">
                        <label className="block font-medium text-amber-900" htmlFor="sale-cust-prefix">
                          Add a prefix for a new customer
                        </label>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            ref={prefixInputRef}
                            id="sale-cust-prefix"
                            type="text"
                            maxLength={60}
                            value={duplicatePrefix}
                            onChange={(e) => {
                              setDuplicatePrefix(e.target.value);
                              setCustomerFormError('');
                            }}
                            placeholder="e.g. Mr., West Branch, Wholesale, VIP"
                            className={`${inputClass} bg-white py-1.5 text-xs flex-1`}
                          />
                          <button
                            type="button"
                            disabled={!customerLookup.prefixedName || customerLookup.prefixedConflict}
                            onClick={applyPrefixedName}
                            className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC] cursor-pointer disabled:opacity-50 whitespace-nowrap"
                          >
                            Apply prefix
                          </button>
                        </div>
                        {customerLookup.prefixedName && (
                          <div
                            className={`text-xs ${
                              customerLookup.prefixedConflict ? 'text-red-700' : 'text-emerald-700'
                            }`}
                          >
                            {customerLookup.prefixedConflict
                              ? `"${customerLookup.prefixedName}" already exists too. Try a different prefix.`
                              : `Will add new customer as "${customerLookup.prefixedName}"`}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {customerFormError && (
                    <div className="text-xs font-medium text-red-700">{customerFormError}</div>
                  )}
                </div>

                <div>
                  <label className={labelClass} htmlFor="sale-date">Sale date</label>
                  <input id="sale-date" type="date" required value={saleDate} onChange={(e) => setSaleDate(e.target.value)} className={inputClass} />
                </div>
              </div>

              {/* Line items */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#334155]">Line items</span>
                  <button
                    type="button"
                    onClick={() =>
                      setCartLines((prev) => [
                        ...prev,
                        { productId: products[0]?.id || '', qty: '1', discount: '0' },
                      ])
                    }
                    className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                  >
                    + Add item
                  </button>
                </div>

                {cartLines.map((line, idx) => {
                  const preview = cartPreview.lineDetails[idx];
                  return (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-end rounded-lg border border-[#E2E8F0] p-2.5">
                      <div className="col-span-12 sm:col-span-5">
                        <label className="block text-[11px] text-[#64748B] mb-1">Product</label>
                        <SearchableSelect
                          options={productOptions}
                          value={line.productId}
                          onChange={(nextId) =>
                            setCartLines((prev) =>
                              prev.map((it, i) => (i === idx ? { ...it, productId: nextId } : it))
                            )
                          }
                          placeholder="Select product..."
                          searchPlaceholder="Search name, SKU, barcode..."
                          emptyMessage="No matching products"
                          minDropdownWidth={320}
                          ariaLabel={`Product for line item ${idx + 1}`}
                        />
                      </div>
                      <div className="col-span-4 sm:col-span-2">
                        <label className="block text-[11px] text-[#64748B] mb-1">Qty</label>
                        <input
                          type="number"
                          min="1"
                          step="1"
                          value={line.qty}
                          onChange={(e) =>
                            setCartLines((prev) => prev.map((it, i) => (i === idx ? { ...it, qty: e.target.value } : it)))
                          }
                          className={`${inputClass} font-mono tabular-nums`}
                        />
                      </div>
                      <div className="col-span-4 sm:col-span-2">
                        <label className="block text-[11px] text-[#64748B] mb-1">Discount</label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={line.discount}
                          onChange={(e) =>
                            setCartLines((prev) => prev.map((it, i) => (i === idx ? { ...it, discount: e.target.value } : it)))
                          }
                          className={`${inputClass} font-mono tabular-nums`}
                        />
                      </div>
                      <div className="col-span-3 sm:col-span-2 text-right pb-2 font-mono text-xs font-medium text-[#0F172A] tabular-nums">
                        {formatMoney(preview?.lineTotal || 0, currency)}
                      </div>
                      <div className="col-span-1 text-right pb-1.5">
                        <button
                          type="button"
                          onClick={() => setCartLines((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-[#94A3B8] hover:text-red-700 cursor-pointer"
                          aria-label="Remove item"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Payment & Totals */}
              <div className="grid sm:grid-cols-2 gap-6 border-t border-[#E2E8F0] pt-4">
                <div className="space-y-3">
                  <div>
                    <label className={labelClass} htmlFor="sale-disc">Order discount ({currency})</label>
                    <input id="sale-disc" type="number" min="0" step="0.01" value={orderDiscount} onChange={(e) => setOrderDiscount(e.target.value)} className={`${inputClass} font-mono tabular-nums`} />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className={labelClass} htmlFor="sale-method">Payment method</label>
                      <select
                        id="sale-method"
                        value={paymentMethod}
                        onChange={(e) => {
                          const m = e.target.value as typeof paymentMethod;
                          setPaymentMethod(m);
                          if (m === 'credit') setAmountPaid('0');
                        }}
                        className={inputClass}
                      >
                        <option value="cash">Cash</option>
                        <option value="card">Card</option>
                        <option value="transfer">Bank Transfer</option>
                        <option value="credit">Credit (Unpaid)</option>
                        <option value="mixed">Mixed</option>
                      </select>
                    </div>
                    <div>
                      <label className={labelClass} htmlFor="sale-paid">Amount paid ({currency})</label>
                      <input
                        id="sale-paid"
                        type="number"
                        min="0"
                        step="0.01"
                        disabled={paymentMethod === 'credit'}
                        value={paymentMethod === 'credit' ? '0' : amountPaid}
                        onChange={(e) => setAmountPaid(e.target.value)}
                        placeholder={String(cartPreview.total)}
                        className={`${inputClass} font-mono tabular-nums disabled:bg-[#F1F5F9]`}
                      />
                    </div>
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="sale-notes">Notes (optional)</label>
                    <input id="sale-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Delivery reference or payment notes" className={inputClass} />
                  </div>
                </div>

                <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] p-4 space-y-2 text-sm h-fit">
                  <div className="flex justify-between text-[#475569]">
                    <span>Subtotal</span>
                    <span className="font-mono tabular-nums">{formatMoney(cartPreview.subtotal, currency)}</span>
                  </div>
                  <div className="flex justify-between text-[#475569]">
                    <span>Discount</span>
                    <span className="font-mono tabular-nums">-{formatMoney(cartPreview.disc, currency)}</span>
                  </div>
                  <div className="flex justify-between text-[#475569]">
                    <span>{activeBusiness?.taxName || 'Tax'} ({taxRate}%)</span>
                    <span className="font-mono tabular-nums">{formatMoney(cartPreview.tax, currency)}</span>
                  </div>
                  <div className="flex justify-between border-t border-[#E2E8F0] pt-2 text-base font-semibold text-[#0F172A]">
                    <span>Total due</span>
                    <span className="font-mono tabular-nums">{formatMoney(cartPreview.total, currency)}</span>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-[#E2E8F0]">
                <button type="button" onClick={() => setCreateOpen(false)} className={btnSecondaryClass}>Cancel</button>
                <button type="submit" disabled={saving || cartLines.length === 0} className={btnPrimaryClass}>
                  {saving ? 'Processing sale...' : 'Complete sale'}
                </button>
              </div>
            </form>
          </Modal>

          {/* Invoice / Receipt Detail Modal */}
          <Modal
            open={Boolean(viewingSale)}
            onClose={() => setViewingSale(null)}
            title={viewingSale ? `Invoice ${viewingSale.invoiceNumber}` : 'Invoice'}
            wide
          >
            {viewingSale && (
              <div className="space-y-6 print-only-full">
                <div className="flex flex-wrap justify-between gap-4 border-b border-[#E2E8F0] pb-4">
                  <div>
                    <div className="text-lg font-bold text-[#0F172A]">{activeBusiness?.name}</div>
                    <div className="text-xs text-[#64748B] space-y-0.5 mt-1">
                      {activeBusiness?.address && <div>{activeBusiness.address}</div>}
                      {[activeBusiness?.email, activeBusiness?.phone].filter(Boolean).length > 0 && (
                        <div>{[activeBusiness?.email, activeBusiness?.phone].filter(Boolean).join(' · ')}</div>
                      )}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-base font-semibold text-[#0F172A]">{viewingSale.invoiceNumber}</div>
                    <div className="text-xs text-[#64748B] mt-1">Date: {formatShortDate(viewingSale.saleDate)}</div>
                    <div className="text-xs text-[#475569] capitalize">
                      Status: {viewingSale.status} · {viewingSale.paymentStatus}
                    </div>
                  </div>
                </div>

                <div className="text-sm">
                  <div className="text-xs text-[#64748B]">Billed to</div>
                  <div className="font-medium text-[#0F172A]">{viewingSale.customerName}</div>
                </div>

                <div className="overflow-x-auto border border-[#E2E8F0] rounded-lg">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-left text-xs text-[#475569]">
                        <th className="py-2 px-3">Item</th>
                        <th className="py-2 px-3 text-right">Qty</th>
                        <th className="py-2 px-3 text-right">Unit price</th>
                        <th className="py-2 px-3 text-right">Discount</th>
                        <th className="py-2 px-3 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F5F9]">
                      {viewingSale.items.map((it, idx) => (
                        <tr key={idx}>
                          <td className="py-2 px-3">
                            <div className="font-medium text-[#0F172A]">{it.productName}</div>
                            <div className="text-xs font-mono text-[#64748B]">{it.sku}</div>
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">{formatNumber(it.qty)}</td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">{formatMoney(it.unitPrice, currency)}</td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">{formatMoney(it.discount, currency)}</td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-medium">{formatMoney(it.lineTotal, currency)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-col sm:flex-row justify-between gap-6">
                  <div className="text-xs text-[#475569] space-y-2 max-w-sm">
                    {salePayments.length > 0 && (
                      <div>
                        <div className="font-semibold text-[#0F172A] mb-1">Payment history</div>
                        {salePayments.map((p) => (
                          <div key={p.id} className="font-mono tabular-nums">
                            {formatShortDate(p.paymentDate)} · {p.method} · {formatMoney(p.amount, currency)}
                          </div>
                        ))}
                      </div>
                    )}
                    {viewingSale.notes && <div>Notes: {viewingSale.notes}</div>}
                    <div className="pt-2 text-[#64748B]">{activeBusiness?.receiptFooter}</div>
                  </div>
                  <div className="w-full sm:w-64 space-y-1.5 text-sm">
                    <div className="flex justify-between text-[#475569]"><span>Subtotal</span><span className="font-mono tabular-nums">{formatMoney(viewingSale.subtotal, currency)}</span></div>
                    <div className="flex justify-between text-[#475569]"><span>Discount</span><span className="font-mono tabular-nums">-{formatMoney(viewingSale.discountTotal, currency)}</span></div>
                    <div className="flex justify-between text-[#475569]"><span>{activeBusiness?.taxName || 'Tax'} ({viewingSale.taxRate}%)</span><span className="font-mono tabular-nums">{formatMoney(viewingSale.taxAmount, currency)}</span></div>
                    <div className="flex justify-between border-t border-[#E2E8F0] pt-1.5 font-semibold text-[#0F172A]"><span>Total</span><span className="font-mono tabular-nums">{formatMoney(viewingSale.totalAmount, currency)}</span></div>
                    <div className="flex justify-between text-emerald-700"><span>Paid</span><span className="font-mono tabular-nums">{formatMoney(viewingSale.amountPaid, currency)}</span></div>
                    <div className="flex justify-between font-medium text-[#0F172A]"><span>Balance due</span><span className="font-mono tabular-nums">{formatMoney(viewingSale.balanceDue, currency)}</span></div>
                  </div>
                </div>

                <div className="flex justify-end gap-2.5 border-t border-[#E2E8F0] pt-4 no-print">
                  <button type="button" onClick={() => window.print()} className={btnSecondaryClass}>
                    <Printer className="h-4 w-4" />
                    Print invoice
                  </button>
                  <button type="button" onClick={() => setViewingSale(null)} className={btnPrimaryClass}>
                    Done
                  </button>
                </div>
              </div>
            )}
          </Modal>

          {/* Record Customer Payment Modal */}
          <Modal
            open={Boolean(payTarget)}
            onClose={() => setPayTarget(null)}
            title={payTarget ? `Record payment · ${payTarget.invoiceNumber}` : 'Record payment'}
          >
            {payTarget && (
              <form onSubmit={(e) => void handleRecordPayment(e)} className="space-y-4">
                <div className="text-sm text-[#475569]">
                  Balance due: <span className="font-mono font-semibold text-[#0F172A]">{formatMoney(payTarget.balanceDue, currency)}</span>
                </div>
                <div>
                  <label className={labelClass} htmlFor="pay-amt">Amount ({currency})</label>
                  <input id="pay-amt" type="number" step="0.01" min="0.01" max={payTarget.balanceDue} required value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className={`${inputClass} font-mono tabular-nums`} />
                </div>
                <div>
                  <label className={labelClass} htmlFor="pay-method">Method</label>
                  <select id="pay-method" value={payMethod} onChange={(e) => setPayMethod(e.target.value as typeof payMethod)} className={inputClass}>
                    <option value="cash">Cash</option>
                    <option value="card">Card</option>
                    <option value="transfer">Bank Transfer</option>
                    <option value="check">Check</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div>
                  <label className={labelClass} htmlFor="pay-notes">Notes (optional)</label>
                  <input id="pay-notes" value={payNotes} onChange={(e) => setPayNotes(e.target.value)} className={inputClass} placeholder="Reference number" />
                </div>
                <div className="flex justify-end gap-2.5 pt-3 border-t border-[#E2E8F0]">
                  <button type="button" onClick={() => setPayTarget(null)} className={btnSecondaryClass}>Cancel</button>
                  <button type="submit" disabled={saving} className={btnPrimaryClass}>
                    {saving ? 'Recording...' : 'Record payment'}
                  </button>
                </div>
              </form>
            )}
          </Modal>

          {/* Cancel / Refund Modal */}
          <Modal
            open={Boolean(cancelTarget)}
            onClose={() => setCancelTarget(null)}
            title={cancelTarget ? `Cancel or refund ${cancelTarget.invoiceNumber}` : 'Cancel sale'}
            subtitle="Restores sold stock quantities back to inventory via ledger entries. This state is final."
          >
            <form onSubmit={(e) => void handleCancelSale(e)} className="space-y-4">
              <div>
                <label className={labelClass} htmlFor="cancel-mode">Action</label>
                <select id="cancel-mode" value={cancelMode} onChange={(e) => setCancelMode(e.target.value as typeof cancelMode)} className={inputClass}>
                  <option value="cancelled">Cancel sale (restore stock)</option>
                  <option value="refunded">Refund sale (restore stock &amp; zero collected)</option>
                </select>
              </div>
              <div>
                <label className={labelClass} htmlFor="cancel-reason">Reason</label>
                <textarea id="cancel-reason" required rows={2} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Customer return, order error..." className={inputClass} />
              </div>
              <div className="flex justify-end gap-2.5 pt-3 border-t border-[#E2E8F0]">
                <button type="button" onClick={() => setCancelTarget(null)} className={btnSecondaryClass}>Keep sale</button>
                <button type="submit" disabled={saving} className="rounded-lg bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800 cursor-pointer disabled:opacity-50">
                  {saving ? 'Processing...' : cancelMode === 'refunded' ? 'Issue refund' : 'Cancel sale'}
                </button>
              </div>
            </form>
          </Modal>
        </>
      )}
    </AppShell>
  );
}
