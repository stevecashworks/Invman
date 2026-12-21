'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDownUp, Boxes, Download, Search } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/components/AuthProvider';
import {
  fetchCollection,
  recordStockMovement,
  type InventoryMovement,
  type Product,
} from '@/lib/businessService';
import { parseFriendlyError } from '@/lib/firestoreErrors';
import {
  downloadCsv,
  formatMoney,
  formatNumber,
  formatTimestamp,
} from '@/lib/format';
import { stockAdjustmentSchema } from '@/lib/validation';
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

export default function InventoryPage() {
  const { activeBusiness, actor, can } = useAuth();
  const currency = activeBusiness?.currency || 'USD';

  const [tab, setTab] = useState<'levels' | 'alerts' | 'ledger'>('levels');
  const [products, setProducts] = useState<Product[]>([]);
  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [productId, setProductId] = useState('');
  const [movType, setMovType] = useState<'addition' | 'reduction' | 'adjustment' | 'damaged' | 'return' | 'transfer'>('addition');
  const [quantity, setQuantity] = useState('1');
  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');

  const loadData = useCallback(async () => {
    if (!activeBusiness || !can('inventory.view')) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [prodData, movData] = await Promise.all([
        fetchCollection<Product>(activeBusiness.id, 'products', 400),
        fetchCollection<InventoryMovement>(activeBusiness.id, 'inventoryMovements', 300, 'createdAt'),
      ]);
      setProducts(prodData);
      setMovements(movData);
    } catch (err) {
      setError(parseFriendlyError(err, 'Failed to load inventory records.'));
    } finally {
      setLoading(false);
    }
  }, [activeBusiness, can]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activeProducts = useMemo(() => products.filter((p) => p.status === 'active'), [products]);

  const productOptions = useMemo(
    () =>
      activeProducts.map((p) => ({
        value: p.id,
        label: p.name,
        sublabel: `${p.sku} · ${formatNumber(p.stockQty)} ${p.unit} on hand`,
        meta: p.location || undefined,
        searchText: `${p.barcode || ''} ${p.category || ''} ${p.variantLabel || ''}`,
      })),
    [activeProducts]
  );

  const valuation = useMemo(() => {
    const costValue = activeProducts.reduce((s, p) => s + Math.max(0, p.stockQty) * p.costPrice, 0);
    const retailValue = activeProducts.reduce((s, p) => s + Math.max(0, p.stockQty) * p.sellingPrice, 0);
    const totalUnits = activeProducts.reduce((s, p) => s + Math.max(0, p.stockQty), 0);
    const alertCount = activeProducts.filter((p) => p.stockQty <= p.minStockThreshold).length;
    return { costValue, retailValue, totalUnits, alertCount };
  }, [activeProducts]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeProducts
      .filter((p) => {
        if (tab === 'alerts' && p.stockQty > p.minStockThreshold) return false;
        if (q && !`${p.name} ${p.sku} ${p.location || ''} ${p.category}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => a.stockQty - b.stockQty);
  }, [activeProducts, tab, search]);

  const filteredMovements = useMemo(() => {
    const q = search.trim().toLowerCase();
    return movements.filter((m) =>
      q ? `${m.productName} ${m.sku} ${m.type} ${m.notes || ''} ${m.userName}`.toLowerCase().includes(q) : true
    );
  }, [movements, search]);

  function openAdjustment(presetProduct?: Product) {
    setProductId(presetProduct?.id || activeProducts[0]?.id || '');
    setMovType('addition');
    setQuantity('1');
    setLocation(presetProduct?.location || 'Main Store');
    setNotes('');
    setModalOpen(true);
  }

  async function handleSubmitMovement(e: React.FormEvent) {
    e.preventDefault();
    if (!activeBusiness || !actor) return;
    setError('');
    setNotice('');

    const parsed = stockAdjustmentSchema.safeParse({
      productId,
      type: movType,
      quantity,
      location,
      notes,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Check movement details.');
      return;
    }

    setSaving(true);
    try {
      await recordStockMovement(
        activeBusiness.id,
        actor,
        parsed.data,
        activeBusiness.allowNegativeStock
      );
      setNotice('Stock movement recorded in the immutable ledger.');
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setError(parseFriendlyError(err, 'Unable to record stock movement.'));
    } finally {
      setSaving(false);
    }
  }

  function exportLedgerCsv() {
    if (tab === 'ledger') {
      downloadCsv(
        `invman-inventory-ledger-${new Date().toISOString().slice(0, 10)}.csv`,
        ['Product', 'SKU', 'Type', 'Previous Qty', 'Change', 'New Qty', 'Unit Cost', 'Location', 'Notes', 'User'],
        filteredMovements.map((m) => [
          m.productName,
          m.sku,
          m.type,
          m.prevQty,
          m.qtyChange,
          m.newQty,
          m.unitCost,
          m.location || '',
          m.notes || '',
          m.userName,
        ])
      );
    } else {
      downloadCsv(
        `invman-stock-valuation-${new Date().toISOString().slice(0, 10)}.csv`,
        ['Product', 'SKU', 'Category', 'Location', 'On Hand', 'Unit', 'Min Threshold', 'Cost', 'Cost Valuation', 'Retail Valuation'],
        filteredProducts.map((p) => [
          p.name,
          p.sku,
          p.category,
          p.location || '',
          p.stockQty,
          p.unit,
          p.minStockThreshold,
          p.costPrice,
          Math.max(0, p.stockQty) * p.costPrice,
          Math.max(0, p.stockQty) * p.sellingPrice,
        ])
      );
    }
  }

  return (
    <AppShell>
      {!can('inventory.view') ? (
        <AccessDenied permissionLabel="view inventory" />
      ) : (
        <>
          <PageHeader
            title="Inventory"
            subtitle="Traceable stock ledger, alerts, and cost-basis valuation."
            actions={
              <>
                <button type="button" onClick={exportLedgerCsv} className={btnSecondaryClass}>
                  <Download className="h-4 w-4" />
                  Export CSV
                </button>
                {can('inventory.adjust') && activeProducts.length > 0 && (
                  <button type="button" onClick={() => openAdjustment()} className={btnPrimaryClass}>
                    <ArrowDownUp className="h-4 w-4" />
                    Record movement
                  </button>
                )}
              </>
            }
          />

          <StatusNotice kind="error" message={error} onDismiss={() => setError('')} />
          <StatusNotice kind="success" message={notice} onDismiss={() => setNotice('')} />

          {/* Valuation Summary Strip */}
          <div className="mb-6 grid grid-cols-2 lg:grid-cols-4 bg-white border border-[#E2E8F0] rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-[#E2E8F0]">
            <div className="px-5 py-4">
              <div className="text-xs text-[#64748B]">Cost valuation</div>
              <div className="mt-1 text-xl font-semibold text-[#0F172A] font-mono tabular-nums">
                {formatMoney(valuation.costValue, currency)}
              </div>
            </div>
            <div className="px-5 py-4">
              <div className="text-xs text-[#64748B]">Retail valuation</div>
              <div className="mt-1 text-xl font-semibold text-[#0F172A] font-mono tabular-nums">
                {formatMoney(valuation.retailValue, currency)}
              </div>
            </div>
            <div className="px-5 py-4">
              <div className="text-xs text-[#64748B]">Total units on hand</div>
              <div className="mt-1 text-xl font-semibold text-[#0F172A] font-mono tabular-nums">
                {formatNumber(valuation.totalUnits)}
              </div>
            </div>
            <div className="px-5 py-4">
              <div className="text-xs text-[#64748B]">Stock alerts</div>
              <div className={`mt-1 text-xl font-semibold font-mono tabular-nums ${valuation.alertCount > 0 ? 'text-amber-700' : 'text-[#0F172A]'}`}>
                {formatNumber(valuation.alertCount)}
              </div>
            </div>
          </div>

          {/* Controls */}
          <div className="mb-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-[#EEF2F6] rounded-lg w-fit">
              <button
                type="button"
                onClick={() => setTab('levels')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  tab === 'levels' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569]'
                }`}
              >
                Stock levels
              </button>
              <button
                type="button"
                onClick={() => setTab('alerts')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  tab === 'alerts' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569]'
                }`}
              >
                Alerts ({valuation.alertCount})
              </button>
              <button
                type="button"
                onClick={() => setTab('ledger')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  tab === 'ledger' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569]'
                }`}
              >
                Movement ledger
              </button>
            </div>

            <div className="relative max-w-sm w-full">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#94A3B8]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tab === 'ledger' ? 'Search SKU, type, user, notes...' : 'Search product, SKU, location...'}
                className={`${inputClass} pl-9`}
              />
            </div>
          </div>

          {loading ? (
            <TableSkeleton rows={6} cols={6} />
          ) : tab === 'ledger' ? (
            filteredMovements.length === 0 ? (
              <EmptyState
                icon={<Boxes className="h-5 w-5" />}
                title="No inventory movements recorded"
                description="Every opening balance, manual adjustment, sale deduction, cancellation restore, and received purchase order writes an immutable entry here."
              />
            ) : (
              <div className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-left text-xs font-medium text-[#475569]">
                        <th className="py-3 px-4">Timestamp</th>
                        <th className="py-3 px-3">Product</th>
                        <th className="py-3 px-3">Movement</th>
                        <th className="py-3 px-3 text-right">Prev</th>
                        <th className="py-3 px-3 text-right">Change</th>
                        <th className="py-3 px-3 text-right">New</th>
                        <th className="py-3 px-4">User &amp; notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F5F9]">
                      {filteredMovements.map((m) => (
                        <tr key={m.id} className="hover:bg-[#F8FAFC]">
                          <td className="py-3 px-4 text-xs text-[#64748B] whitespace-nowrap">
                            {formatTimestamp(m.createdAt)}
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-medium text-[#0F172A]">{m.productName}</div>
                            <div className="text-xs font-mono text-[#64748B]">{m.sku}</div>
                          </td>
                          <td className="py-3 px-3 text-xs capitalize text-[#334155] whitespace-nowrap">
                            {m.type.replace('_', ' ')}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-[#64748B]">
                            {formatNumber(m.prevQty)}
                          </td>
                          <td
                            className={`py-3 px-3 text-right font-mono tabular-nums font-medium ${
                              m.qtyChange > 0
                                ? 'text-emerald-700'
                                : m.qtyChange < 0
                                ? 'text-red-700'
                                : 'text-[#475569]'
                            }`}
                          >
                            {m.qtyChange > 0 ? `+${formatNumber(m.qtyChange)}` : formatNumber(m.qtyChange)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-[#0F172A]">
                            {formatNumber(m.newQty)}
                          </td>
                          <td className="py-3 px-4 text-xs text-[#475569]">
                            <div className="font-medium text-[#0F172A]">{m.userName}</div>
                            <div className="truncate max-w-[260px] text-[#64748B]">
                              {[m.location, m.notes].filter(Boolean).join(' · ') || '—'}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          ) : filteredProducts.length === 0 ? (
            <EmptyState
              icon={<Boxes className="h-5 w-5" />}
              title={tab === 'alerts' ? 'No low-stock or out-of-stock alerts' : 'No active products to track'}
              description={
                tab === 'alerts'
                  ? 'All active products are currently above their minimum stock threshold.'
                  : 'Add products first to start tracking quantities and stock valuation.'
              }
            />
          ) : (
            <div className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-left text-xs font-medium text-[#475569]">
                      <th className="py-3 px-4">Product</th>
                      <th className="py-3 px-3">Location</th>
                      <th className="py-3 px-3 text-right">On hand</th>
                      <th className="py-3 px-3 text-right">Threshold</th>
                      <th className="py-3 px-3 text-right">Cost value</th>
                      <th className="py-3 px-3">Health</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {filteredProducts.map((p) => {
                      const state =
                        p.stockQty <= 0
                          ? { label: 'Out of stock', cls: 'text-red-700' }
                          : p.stockQty <= p.minStockThreshold
                          ? { label: 'Low stock', cls: 'text-amber-700' }
                          : { label: 'Healthy', cls: 'text-emerald-700' };
                      return (
                        <tr key={p.id} className="hover:bg-[#F8FAFC]">
                          <td className="py-3 px-4">
                            <div className="font-medium text-[#0F172A]">{p.name}</div>
                            <div className="text-xs font-mono text-[#64748B]">{p.sku} · {p.category}</div>
                          </td>
                          <td className="py-3 px-3 text-[#475569]">{p.location || 'Main Store'}</td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-[#0F172A]">
                            {formatNumber(p.stockQty)} <span className="text-xs font-sans text-[#64748B]">{p.unit}</span>
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-[#64748B]">
                            {formatNumber(p.minStockThreshold)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-[#0F172A]">
                            {formatMoney(Math.max(0, p.stockQty) * p.costPrice, currency)}
                          </td>
                          <td className={`py-3 px-3 text-xs font-medium whitespace-nowrap ${state.cls}`}>
                            {state.label}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {can('inventory.adjust') && (
                              <button
                                type="button"
                                onClick={() => openAdjustment(p)}
                                className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                              >
                                Adjust
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <Modal
            open={modalOpen}
            onClose={() => setModalOpen(false)}
            title="Record stock movement"
            subtitle="Every change creates an immutable entry in the inventory ledger."
          >
            <form onSubmit={(e) => void handleSubmitMovement(e)} className="space-y-4">
              <div>
                <label className={labelClass} htmlFor="mov-prod">Product</label>
                <SearchableSelect
                  id="mov-prod"
                  options={productOptions}
                  value={productId}
                  onChange={(nextId) => {
                    setProductId(nextId);
                    const picked = activeProducts.find((p) => p.id === nextId);
                    if (picked?.location) setLocation(picked.location);
                  }}
                  placeholder="Select product..."
                  searchPlaceholder="Search product name, SKU, barcode..."
                  emptyMessage="No matching products"
                  minDropdownWidth={320}
                />
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelClass} htmlFor="mov-type">Movement type</label>
                  <select
                    id="mov-type"
                    value={movType}
                    onChange={(e) => setMovType(e.target.value as typeof movType)}
                    className={inputClass}
                  >
                    <option value="addition">Stock addition (+)</option>
                    <option value="reduction">Stock reduction (-)</option>
                    <option value="adjustment">Cycle count adjustment (+/-)</option>
                    <option value="damaged">Damaged / Shrinkage (-)</option>
                    <option value="return">Customer return (+)</option>
                    <option value="transfer">Location transfer note</option>
                  </select>
                </div>
                <div>
                  <label className={labelClass} htmlFor="mov-qty">
                    {movType === 'adjustment' ? 'Signed delta (+/-)' : 'Quantity'}
                  </label>
                  <input
                    id="mov-qty"
                    type="number"
                    step="1"
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </div>
              </div>
              <div>
                <label className={labelClass} htmlFor="mov-loc">Location / Branch</label>
                <input
                  id="mov-loc"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Main Store / Warehouse B"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="mov-notes">Reason or reference notes</label>
                <textarea
                  id="mov-notes"
                  required
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Explain why stock is changing (e.g. shelf count correction, transit damage)"
                  className={inputClass}
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-3 border-t border-[#E2E8F0]">
                <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryClass}>Cancel</button>
                <button type="submit" disabled={saving} className={btnPrimaryClass}>
                  {saving ? 'Recording...' : 'Commit movement'}
                </button>
              </div>
            </form>
          </Modal>
        </>
      )}
    </AppShell>
  );
}
