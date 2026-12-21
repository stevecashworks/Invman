'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, CreditCard, Edit2, Plus, Search, Trash2, Truck } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/components/AuthProvider';
import {
  createParty,
  createPurchaseOrder,
  fetchCollection,
  receivePurchaseOrder,
  recordSupplierPayment,
  updateParty,
  type Product,
  type Purchase,
  type Supplier,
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
import { partySchema } from '@/lib/validation';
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

interface PoLine {
  productId: string;
  qty: string;
  unitCost: string;
}

export default function PurchasesPage() {
  const { activeBusiness, actor, can } = useAuth();
  const currency = activeBusiness?.currency || 'USD';

  const [tab, setTab] = useState<'orders' | 'suppliers'>('orders');
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);

  // PO Modal
  const [poOpen, setPoOpen] = useState(false);
  const [poSupplierId, setPoSupplierId] = useState('');
  const [poDate, setPoDate] = useState(todayISO());
  const [poTax, setPoTax] = useState('0');
  const [poPaid, setPoPaid] = useState('0');
  const [poMethod, setPoMethod] = useState<'cash' | 'card' | 'transfer' | 'check' | 'other'>('transfer');
  const [poNotes, setPoNotes] = useState('');
  const [poLines, setPoLines] = useState<PoLine[]>([]);

  // Receive Confirm Modal
  const [receiveTarget, setReceiveTarget] = useState<Purchase | null>(null);

  // Supplier Payment Modal
  const [payTarget, setPayTarget] = useState<Purchase | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'cash' | 'card' | 'transfer' | 'check' | 'other'>('transfer');
  const [payNotes, setPayNotes] = useState('');
  const [payKey, setPayKey] = useState('');

  // Supplier Modal
  const [supOpen, setSupOpen] = useState(false);
  const [editingSup, setEditingSup] = useState<Supplier | null>(null);
  const [supName, setSupName] = useState('');
  const [supContact, setSupContact] = useState('');
  const [supEmail, setSupEmail] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supAddress, setSupAddress] = useState('');
  const [supNotes, setSupNotes] = useState('');

  const loadData = useCallback(async () => {
    if (!activeBusiness || !can('purchases.view')) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [poData, supData, prodData] = await Promise.all([
        fetchCollection<Purchase>(activeBusiness.id, 'purchases', 250, 'createdAt'),
        can('suppliers.view') || can('purchases.create')
          ? fetchCollection<Supplier>(activeBusiness.id, 'suppliers', 250)
          : Promise.resolve([]),
        can('products.view') || can('purchases.create')
          ? fetchCollection<Product>(activeBusiness.id, 'products', 400)
          : Promise.resolve([]),
      ]);
      setPurchases(poData);
      setSuppliers(supData);
      setProducts(prodData.filter((p) => p.status === 'active'));
    } catch (err) {
      setError(parseFriendlyError(err, 'Failed to load purchases & suppliers.'));
    } finally {
      setLoading(false);
    }
  }, [activeBusiness, can]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function openNewPo() {
    setPoSupplierId(suppliers[0]?.id || '');
    setPoDate(todayISO());
    setPoTax('0');
    setPoPaid('0');
    setPoMethod('transfer');
    setPoNotes('');
    setPoLines(
      products[0]
        ? [{ productId: products[0].id, qty: '10', unitCost: String(products[0].costPrice) }]
        : []
    );
    setPoOpen(true);
  }

  function openNewSupplier() {
    setEditingSup(null);
    setSupName('');
    setSupContact('');
    setSupEmail('');
    setSupPhone('');
    setSupAddress('');
    setSupNotes('');
    setSupOpen(true);
  }

  function openEditSupplier(s: Supplier) {
    setEditingSup(s);
    setSupName(s.name);
    setSupContact(s.contactName || '');
    setSupEmail(s.email || '');
    setSupPhone(s.phone || '');
    setSupAddress(s.address || '');
    setSupNotes(s.notes || '');
    setSupOpen(true);
  }

  const poSubtotal = useMemo(
    () =>
      roundMoney(
        poLines.reduce((sum, l) => sum + Math.max(0, Number(l.qty) || 0) * Math.max(0, Number(l.unitCost) || 0), 0)
      ),
    [poLines]
  );
  const poTotal = roundMoney(poSubtotal + Math.max(0, Number(poTax) || 0));

  async function handleSaveSupplier(e: React.FormEvent) {
    e.preventDefault();
    if (!activeBusiness || !actor) return;
    setError('');
    const parsed = partySchema.safeParse({
      name: supName,
      contactName: supContact,
      email: supEmail,
      phone: supPhone,
      address: supAddress,
      notes: supNotes,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Check supplier details.');
      return;
    }
    setSaving(true);
    try {
      if (editingSup) {
        await updateParty(activeBusiness.id, 'suppliers', editingSup.id, actor, {
          ...parsed.data,
          status: editingSup.status,
        });
        setNotice(`Updated supplier "${parsed.data.name}".`);
      } else {
        await createParty(activeBusiness.id, 'suppliers', actor, parsed.data);
        setNotice(`Registered supplier "${parsed.data.name}".`);
      }
      setSupOpen(false);
      await loadData();
    } catch (err) {
      setError(parseFriendlyError(err, 'Could not save supplier.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleCreatePo(e: React.FormEvent) {
    e.preventDefault();
    if (!activeBusiness || !actor) return;
    setError('');
    if (!poSupplierId) {
      setError('Select or register a supplier first.');
      return;
    }
    setSaving(true);
    try {
      await createPurchaseOrder(activeBusiness.id, actor, {
        supplierId: poSupplierId,
        items: poLines.map((l) => ({
          productId: l.productId,
          qty: Number(l.qty) || 0,
          unitCost: Number(l.unitCost) || 0,
        })),
        taxAmount: Number(poTax) || 0,
        amountPaid: Number(poPaid) || 0,
        paymentMethod: poMethod,
        orderDate: poDate,
        notes: poNotes,
      });
      setPoOpen(false);
      setNotice('Purchase order created. Stock will increase once you mark goods as received.');
      await loadData();
    } catch (err) {
      setError(parseFriendlyError(err, 'Failed to create purchase order.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleReceiveGoods() {
    if (!activeBusiness || !actor || !receiveTarget) return;
    setSaving(true);
    setError('');
    try {
      await receivePurchaseOrder(activeBusiness.id, receiveTarget.id, actor);
      setNotice(`Received ${receiveTarget.poNumber}. Stock quantities and inventory ledger updated.`);
      setReceiveTarget(null);
      await loadData();
    } catch (err) {
      setError(parseFriendlyError(err, 'Could not receive purchase order.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleSupplierPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!activeBusiness || !actor || !payTarget) return;
    setSaving(true);
    setError('');
    try {
      await recordSupplierPayment(activeBusiness.id, payTarget.id, actor, {
        amount: Number(payAmount) || 0,
        method: payMethod,
        paymentDate: todayISO(),
        notes: payNotes,
        idempotencyKey: payKey,
      });
      setNotice(`Recorded supplier payment on ${payTarget.poNumber}.`);
      setPayTarget(null);
      await loadData();
    } catch (err) {
      setError(parseFriendlyError(err, 'Unable to record supplier payment.'));
    } finally {
      setSaving(false);
    }
  }

  const filteredPos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return purchases.filter((p) =>
      q ? `${p.poNumber} ${p.supplierName} ${p.status}`.toLowerCase().includes(q) : true
    );
  }, [purchases, search]);

  const filteredSuppliers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return suppliers.filter((s) =>
      q ? `${s.name} ${s.contactName || ''} ${s.email || ''} ${s.phone || ''}`.toLowerCase().includes(q) : true
    );
  }, [suppliers, search]);

  const supplierOptions = useMemo(
    () =>
      suppliers.map((s) => ({
        value: s.id,
        label: s.name,
        sublabel: [s.contactName, s.phone, s.email].filter(Boolean).join(' · ') || undefined,
        meta: s.outstandingBalance > 0 ? `Due ${formatMoney(s.outstandingBalance, currency)}` : undefined,
        searchText: s.address || '',
      })),
    [suppliers, currency]
  );

  const productOptions = useMemo(
    () =>
      products.map((p) => ({
        value: p.id,
        label: p.name,
        sublabel: `${p.sku} · ${formatNumber(p.stockQty)} ${p.unit} on hand`,
        meta: formatMoney(p.costPrice, currency),
        searchText: `${p.barcode || ''} ${p.category || ''} ${p.variantLabel || ''}`,
      })),
    [products, currency]
  );

  return (
    <AppShell>
      {!can('purchases.view') ? (
        <AccessDenied permissionLabel="view purchases" />
      ) : (
        <>
          <PageHeader
            title="Purchases & Suppliers"
            subtitle="Stock increases only when purchase orders are marked as received."
            actions={
              <>
                {can('suppliers.manage') && (
                  <button type="button" onClick={openNewSupplier} className={btnSecondaryClass}>
                    <Plus className="h-4 w-4" />
                    Add supplier
                  </button>
                )}
                {can('purchases.create') && (
                  <button
                    type="button"
                    onClick={openNewPo}
                    className={btnPrimaryClass}
                    disabled={suppliers.length === 0 || products.length === 0}
                  >
                    <Plus className="h-4 w-4" />
                    New purchase order
                  </button>
                )}
              </>
            }
          />

          <StatusNotice kind="error" message={error} onDismiss={() => setError('')} />
          <StatusNotice kind="success" message={notice} onDismiss={() => setNotice('')} />

          <div className="mb-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-[#EEF2F6] rounded-lg w-fit">
              <button
                type="button"
                onClick={() => setTab('orders')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  tab === 'orders' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569]'
                }`}
              >
                Purchase orders ({purchases.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('suppliers')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  tab === 'suppliers' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569]'
                }`}
              >
                Suppliers ({suppliers.length})
              </button>
            </div>
            <div className="relative max-w-sm w-full">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#94A3B8]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tab === 'orders' ? 'Search PO #, supplier...' : 'Search supplier name, email...'}
                className={`${inputClass} pl-9`}
              />
            </div>
          </div>

          {loading ? (
            <TableSkeleton rows={5} cols={6} />
          ) : tab === 'orders' ? (
            filteredPos.length === 0 ? (
              <EmptyState
                icon={<Truck className="h-5 w-5" />}
                title="No purchase orders yet"
                description="Register a supplier and create a purchase order. When shipments arrive, mark them received to update stock levels."
                action={
                  suppliers.length === 0 && can('suppliers.manage') ? (
                    <button type="button" onClick={openNewSupplier} className={btnPrimaryClass}>
                      Register first supplier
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
                        <th className="py-3 px-4">PO #</th>
                        <th className="py-3 px-3">Supplier</th>
                        <th className="py-3 px-3">Ordered</th>
                        <th className="py-3 px-3 text-right">Total</th>
                        <th className="py-3 px-3 text-right">Balance due</th>
                        <th className="py-3 px-3">Delivery</th>
                        <th className="py-3 px-3">Payment</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F5F9]">
                      {filteredPos.map((po) => (
                        <tr key={po.id} className="hover:bg-[#F8FAFC]">
                          <td className="py-3 px-4 font-mono text-xs font-medium text-[#0F172A]">{po.poNumber}</td>
                          <td className="py-3 px-3">
                            <div className="font-medium text-[#0F172A]">{po.supplierName}</div>
                            <div className="text-xs text-[#64748B]">{po.items.length} line item(s)</div>
                          </td>
                          <td className="py-3 px-3 text-xs text-[#475569]">{formatShortDate(po.orderDate)}</td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums font-medium">{formatMoney(po.totalAmount, currency)}</td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">{formatMoney(po.balanceDue, currency)}</td>
                          <td className={`py-3 px-3 text-xs capitalize ${po.status === 'received' ? 'text-emerald-700' : po.status === 'cancelled' ? 'text-red-700' : 'text-amber-700'}`}>
                            {po.status}
                          </td>
                          <td className={`py-3 px-3 text-xs capitalize ${po.paymentStatus === 'paid' ? 'text-emerald-700' : po.paymentStatus === 'partial' ? 'text-amber-700' : 'text-red-700'}`}>
                            {po.paymentStatus}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {can('purchases.receive') && po.status === 'ordered' && (
                                <button
                                  type="button"
                                  onClick={() => setReceiveTarget(po)}
                                  className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 cursor-pointer"
                                >
                                  <Check className="h-3 w-3" /> Receive
                                </button>
                              )}
                              {can('purchases.create') && po.status !== 'cancelled' && po.balanceDue > 0.009 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPayTarget(po);
                                    setPayAmount(String(po.balanceDue));
                                    setPayMethod('transfer');
                                    setPayNotes('');
                                    setPayKey(generateId('pp'));
                                  }}
                                  className="rounded p-1.5 text-[#1D4ED8] hover:bg-blue-50 cursor-pointer"
                                  title="Pay supplier"
                                >
                                  <CreditCard className="h-3.5 w-3.5" />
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
            )
          ) : filteredSuppliers.length === 0 ? (
            <EmptyState
              icon={<Truck className="h-5 w-5" />}
              title="No suppliers registered"
              description="Add your vendors and wholesalers to track purchase orders, unit costs, and outstanding payables."
              action={
                can('suppliers.manage') ? (
                  <button type="button" onClick={openNewSupplier} className={btnPrimaryClass}>
                    Add first supplier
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
                      <th className="py-3 px-4">Supplier</th>
                      <th className="py-3 px-3">Contact</th>
                      <th className="py-3 px-3 text-right">Total ordered</th>
                      <th className="py-3 px-3 text-right">Total paid</th>
                      <th className="py-3 px-3 text-right">Payable balance</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {filteredSuppliers.map((s) => (
                      <tr key={s.id} className="hover:bg-[#F8FAFC]">
                        <td className="py-3 px-4">
                          <div className="font-medium text-[#0F172A]">{s.name}</div>
                          <div className="text-xs text-[#64748B]">{s.address || '—'}</div>
                        </td>
                        <td className="py-3 px-3 text-xs text-[#475569]">
                          <div>{s.contactName || '—'}</div>
                          <div className="text-[#64748B]">{[s.email, s.phone].filter(Boolean).join(' · ')}</div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">{formatMoney(s.totalPurchases, currency)}</td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-700">{formatMoney(s.totalPaid, currency)}</td>
                        <td className={`py-3 px-3 text-right font-mono tabular-nums font-medium ${s.outstandingBalance > 0 ? 'text-amber-700' : 'text-[#0F172A]'}`}>
                          {formatMoney(s.outstandingBalance, currency)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {can('suppliers.manage') && (
                            <button
                              type="button"
                              onClick={() => openEditSupplier(s)}
                              className="rounded p-1.5 text-[#475569] hover:bg-[#EEF2F6] cursor-pointer"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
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

          {/* Create PO Modal */}
          <Modal open={poOpen} onClose={() => setPoOpen(false)} title="Create purchase order" subtitle="Inventory quantities will only increase when goods are received." wide>
            <form onSubmit={(e) => void handleCreatePo(e)} className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelClass} htmlFor="po-sup">Supplier</label>
                  <SearchableSelect
                    id="po-sup"
                    options={supplierOptions}
                    value={poSupplierId}
                    onChange={setPoSupplierId}
                    placeholder="Select supplier..."
                    searchPlaceholder="Search supplier, contact, email..."
                    emptyMessage="No matching suppliers"
                    minDropdownWidth={280}
                  />
                </div>
                <div>
                  <label className={labelClass} htmlFor="po-date">Order date</label>
                  <input id="po-date" type="date" required value={poDate} onChange={(e) => setPoDate(e.target.value)} className={inputClass} />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#334155]">Order items</span>
                  <button
                    type="button"
                    onClick={() => setPoLines((prev) => [...prev, { productId: products[0]?.id || '', qty: '10', unitCost: String(products[0]?.costPrice || 0) }])}
                    className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                  >
                    + Add line
                  </button>
                </div>
                {poLines.map((line, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-end rounded-lg border border-[#E2E8F0] p-2.5">
                    <div className="col-span-12 sm:col-span-5">
                      <label className="block text-[11px] text-[#64748B] mb-1">Product</label>
                      <SearchableSelect
                        options={productOptions}
                        value={line.productId}
                        onChange={(nextId) => {
                          const prod = products.find((p) => p.id === nextId);
                          setPoLines((prev) =>
                            prev.map((it, i) => (i === idx ? { ...it, productId: nextId, unitCost: String(prod?.costPrice || 0) } : it))
                          );
                        }}
                        placeholder="Select product..."
                        searchPlaceholder="Search product name, SKU..."
                        emptyMessage="No matching products"
                        minDropdownWidth={320}
                        ariaLabel={`Product for order line ${idx + 1}`}
                      />
                    </div>
                    <div className="col-span-4 sm:col-span-2">
                      <label className="block text-[11px] text-[#64748B] mb-1">Qty</label>
                      <input type="number" min="1" step="1" value={line.qty} onChange={(e) => setPoLines((prev) => prev.map((it, i) => (i === idx ? { ...it, qty: e.target.value } : it)))} className={`${inputClass} font-mono tabular-nums`} />
                    </div>
                    <div className="col-span-4 sm:col-span-2">
                      <label className="block text-[11px] text-[#64748B] mb-1">Unit cost</label>
                      <input type="number" min="0" step="0.01" value={line.unitCost} onChange={(e) => setPoLines((prev) => prev.map((it, i) => (i === idx ? { ...it, unitCost: e.target.value } : it)))} className={`${inputClass} font-mono tabular-nums`} />
                    </div>
                    <div className="col-span-3 sm:col-span-2 text-right pb-2 font-mono text-xs tabular-nums">
                      {formatMoney((Number(line.qty) || 0) * (Number(line.unitCost) || 0), currency)}
                    </div>
                    <div className="col-span-1 text-right pb-1.5">
                      <button type="button" onClick={() => setPoLines((prev) => prev.filter((_, i) => i !== idx))} className="text-[#94A3B8] hover:text-red-700 cursor-pointer">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid sm:grid-cols-3 gap-4 border-t border-[#E2E8F0] pt-4">
                <div>
                  <label className={labelClass} htmlFor="po-tax">Tax / Shipping ({currency})</label>
                  <input id="po-tax" type="number" min="0" step="0.01" value={poTax} onChange={(e) => setPoTax(e.target.value)} className={`${inputClass} font-mono tabular-nums`} />
                </div>
                <div>
                  <label className={labelClass} htmlFor="po-paid">Initial deposit ({currency})</label>
                  <input id="po-paid" type="number" min="0" step="0.01" value={poPaid} onChange={(e) => setPoPaid(e.target.value)} className={`${inputClass} font-mono tabular-nums`} />
                </div>
                <div>
                  <label className={labelClass} htmlFor="po-method">Payment method</label>
                  <select id="po-method" value={poMethod} onChange={(e) => setPoMethod(e.target.value as typeof poMethod)} className={inputClass}>
                    <option value="transfer">Bank Transfer</option>
                    <option value="cash">Cash</option>
                    <option value="card">Card</option>
                    <option value="check">Check</option>
                    <option value="other">Other</option>
                  </select>
                </div>
              </div>
              <div className="flex items-center justify-between text-sm font-semibold text-[#0F172A]">
                <span>Total PO value</span>
                <span className="font-mono tabular-nums">{formatMoney(poTotal, currency)}</span>
              </div>
              <input value={poNotes} onChange={(e) => setPoNotes(e.target.value)} placeholder="Delivery terms or reference notes (optional)" className={inputClass} />
              <div className="flex justify-end gap-2.5 pt-3 border-t border-[#E2E8F0]">
                <button type="button" onClick={() => setPoOpen(false)} className={btnSecondaryClass}>Cancel</button>
                <button type="submit" disabled={saving || poLines.length === 0} className={btnPrimaryClass}>
                  {saving ? 'Creating...' : 'Create PO'}
                </button>
              </div>
            </form>
          </Modal>

          {/* Receive Goods Confirm */}
          <ConfirmModal
            open={Boolean(receiveTarget)}
            onClose={() => setReceiveTarget(null)}
            onConfirm={() => void handleReceiveGoods()}
            loading={saving}
            title={receiveTarget ? `Receive ${receiveTarget.poNumber}` : 'Receive purchase order'}
            message="Confirming receipt will add all ordered quantities to inventory stock, update product purchase costs, and record immutable ledger entries."
            confirmLabel="Confirm goods received"
          />

          {/* Supplier Payment Modal */}
          <Modal open={Boolean(payTarget)} onClose={() => setPayTarget(null)} title={payTarget ? `Pay supplier · ${payTarget.poNumber}` : 'Supplier payment'}>
            {payTarget && (
              <form onSubmit={(e) => void handleSupplierPayment(e)} className="space-y-4">
                <div className="text-sm text-[#475569]">
                  Supplier balance due: <span className="font-mono font-semibold text-[#0F172A]">{formatMoney(payTarget.balanceDue, currency)}</span>
                </div>
                <div>
                  <label className={labelClass} htmlFor="sp-amt">Amount ({currency})</label>
                  <input id="sp-amt" type="number" step="0.01" min="0.01" max={payTarget.balanceDue} required value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className={`${inputClass} font-mono tabular-nums`} />
                </div>
                <div>
                  <label className={labelClass} htmlFor="sp-method">Payment method</label>
                  <select id="sp-method" value={payMethod} onChange={(e) => setPayMethod(e.target.value as typeof payMethod)} className={inputClass}>
                    <option value="transfer">Bank Transfer</option>
                    <option value="cash">Cash</option>
                    <option value="card">Card</option>
                    <option value="check">Check</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div>
                  <label className={labelClass} htmlFor="sp-notes">Notes (optional)</label>
                  <input id="sp-notes" value={payNotes} onChange={(e) => setPayNotes(e.target.value)} className={inputClass} placeholder="Transfer reference" />
                </div>
                <div className="flex justify-end gap-2.5 pt-3 border-t border-[#E2E8F0]">
                  <button type="button" onClick={() => setPayTarget(null)} className={btnSecondaryClass}>Cancel</button>
                  <button type="submit" disabled={saving} className={btnPrimaryClass}>
                    {saving ? 'Saving...' : 'Record payment'}
                  </button>
                </div>
              </form>
            )}
          </Modal>

          {/* Supplier Modal */}
          <Modal open={supOpen} onClose={() => setSupOpen(false)} title={editingSup ? 'Edit supplier' : 'Register supplier'}>
            <form onSubmit={(e) => void handleSaveSupplier(e)} className="space-y-4">
              <div><label className={labelClass}>Company name</label><input required value={supName} onChange={(e) => setSupName(e.target.value)} className={inputClass} /></div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div><label className={labelClass}>Contact person</label><input value={supContact} onChange={(e) => setSupContact(e.target.value)} className={inputClass} /></div>
                <div><label className={labelClass}>Phone</label><input value={supPhone} onChange={(e) => setSupPhone(e.target.value)} className={inputClass} /></div>
              </div>
              <div><label className={labelClass}>Email</label><input type="email" value={supEmail} onChange={(e) => setSupEmail(e.target.value)} className={inputClass} /></div>
              <div><label className={labelClass}>Address</label><input value={supAddress} onChange={(e) => setSupAddress(e.target.value)} className={inputClass} /></div>
              <div><label className={labelClass}>Notes</label><textarea rows={2} value={supNotes} onChange={(e) => setSupNotes(e.target.value)} className={inputClass} /></div>
              <div className="flex justify-end gap-2.5 pt-3 border-t border-[#E2E8F0]">
                <button type="button" onClick={() => setSupOpen(false)} className={btnSecondaryClass}>Cancel</button>
                <button type="submit" disabled={saving} className={btnPrimaryClass}>{saving ? 'Saving...' : 'Save supplier'}</button>
              </div>
            </form>
          </Modal>
        </>
      )}
    </AppShell>
  );
}
