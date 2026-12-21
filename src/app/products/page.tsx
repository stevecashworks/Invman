'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, Download, Edit2, Package, Plus, RotateCcw, Search } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/components/AuthProvider';
import {
  createProductWithInitialStock,
  fetchCollection,
  setProductStatus,
  updateProductDetails,
  type Product,
} from '@/lib/businessService';
import { parseFriendlyError } from '@/lib/firestoreErrors';
import { downloadCsv, formatMoney, formatNumber } from '@/lib/format';
import { productSchema } from '@/lib/validation';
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

const PAGE_SIZE = 15;

export default function ProductsPage() {
  const { activeBusiness, actor, can } = useAuth();
  const currency = activeBusiness?.currency || 'USD';

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'active' | 'archived' | 'all'>('active');
  const [sortBy, setSortBy] = useState<'name' | 'stock' | 'price' | 'sku'>('name');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [saving, setSaving] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<Product | null>(null);

  // Form state
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [category, setCategory] = useState('General');
  const [description, setDescription] = useState('');
  const [unit, setUnit] = useState('pcs');
  const [variantLabel, setVariantLabel] = useState('');
  const [location, setLocation] = useState('Main Store');
  const [costPrice, setCostPrice] = useState('0');
  const [sellingPrice, setSellingPrice] = useState('0');
  const [stockQty, setStockQty] = useState('0');
  const [minStockThreshold, setMinStockThreshold] = useState('5');

  const loadProducts = useCallback(async () => {
    if (!activeBusiness || !can('products.view')) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await fetchCollection<Product>(activeBusiness.id, 'products', 400);
      setProducts(data);
    } catch (err) {
      setError(parseFriendlyError(err, 'Failed to load products.'));
    } finally {
      setLoading(false);
    }
  }, [activeBusiness, can]);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  useEffect(() => {
    if (typeof window !== 'undefined' && can('products.create')) {
      const params = new URLSearchParams(window.location.search);
      if (params.get('new') === '1') {
        openCreateModal();
        window.history.replaceState({}, '', '/products');
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function openCreateModal() {
    setEditing(null);
    setName('');
    setSku('');
    setBarcode('');
    setCategory('General');
    setDescription('');
    setUnit('pcs');
    setVariantLabel('');
    setLocation('Main Store');
    setCostPrice('0');
    setSellingPrice('0');
    setStockQty('0');
    setMinStockThreshold('5');
    setModalOpen(true);
  }

  function openEditModal(p: Product) {
    setEditing(p);
    setName(p.name);
    setSku(p.sku);
    setBarcode(p.barcode || '');
    setCategory(p.category);
    setDescription(p.description || '');
    setUnit(p.unit);
    setVariantLabel(p.variantLabel || '');
    setLocation(p.location || 'Main Store');
    setCostPrice(String(p.costPrice));
    setSellingPrice(String(p.sellingPrice));
    setStockQty(String(p.stockQty));
    setMinStockThreshold(String(p.minStockThreshold));
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!activeBusiness || !actor) return;
    setError('');
    setNotice('');

    const parsed = productSchema.safeParse({
      name,
      sku,
      barcode,
      category,
      description,
      unit,
      variantLabel,
      location,
      costPrice,
      sellingPrice,
      stockQty: editing ? 0 : stockQty,
      minStockThreshold,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Check product details.');
      return;
    }

    setSaving(true);
    try {
      if (editing) {
        await updateProductDetails(activeBusiness.id, editing.id, actor, parsed.data);
        setNotice(`Updated "${parsed.data.name}". Stock quantities are adjusted only through the Inventory ledger.`);
      } else {
        await createProductWithInitialStock(activeBusiness.id, actor, parsed.data);
        setNotice(`Created "${parsed.data.name}" (${parsed.data.sku.toUpperCase()}).`);
      }
      setModalOpen(false);
      await loadProducts();
    } catch (err) {
      setError(parseFriendlyError(err, 'Could not save product.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleArchive() {
    if (!activeBusiness || !actor || !archiveTarget) return;
    const nextStatus = archiveTarget.status === 'active' ? 'archived' : 'active';
    setSaving(true);
    setError('');
    try {
      await setProductStatus(activeBusiness.id, archiveTarget, nextStatus, actor);
      setNotice(`${nextStatus === 'archived' ? 'Archived' : 'Restored'} "${archiveTarget.name}".`);
      setArchiveTarget(null);
      await loadProducts();
    } catch (err) {
      setError(parseFriendlyError(err, 'Unable to update product status.'));
    } finally {
      setSaving(false);
    }
  }

  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => set.add(p.category));
    return Array.from(set).sort();
  }, [products]);

  const categoryOptions = useMemo(
    () => [
      { value: 'all', label: 'All categories', meta: String(products.length) },
      ...categories.map((c) => ({
        value: c,
        label: c,
      })),
    ],
    [categories, products.length]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products
      .filter((p) => {
        if (statusFilter !== 'all' && p.status !== statusFilter) return false;
        if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
        if (
          q &&
          !`${p.name} ${p.sku} ${p.barcode || ''} ${p.category} ${p.variantLabel || ''}`
            .toLowerCase()
            .includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'stock') return a.stockQty - b.stockQty;
        if (sortBy === 'price') return b.sellingPrice - a.sellingPrice;
        if (sortBy === 'sku') return a.sku.localeCompare(b.sku);
        return a.name.localeCompare(b.name);
      });
  }, [products, search, categoryFilter, statusFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageItems = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  function exportProductsCsv() {
    downloadCsv(
      `invman-products-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Name', 'SKU', 'Barcode', 'Category', 'Variant', 'Unit', 'Location', 'Cost', 'Selling Price', 'Stock', 'Min Threshold', 'Status'],
      filtered.map((p) => [
        p.name,
        p.sku,
        p.barcode || '',
        p.category,
        p.variantLabel || '',
        p.unit,
        p.location || '',
        p.costPrice,
        p.sellingPrice,
        p.stockQty,
        p.minStockThreshold,
        p.status,
      ])
    );
  }

  return (
    <AppShell>
      {!can('products.view') ? (
        <AccessDenied permissionLabel="view products" />
      ) : (
        <>
          <PageHeader
            title="Products"
            subtitle="Catalog items, unique SKUs, pricing, stock thresholds, and archival status."
            actions={
              <>
                <button type="button" onClick={exportProductsCsv} className={btnSecondaryClass} disabled={filtered.length === 0}>
                  <Download className="h-4 w-4" />
                  Export CSV
                </button>
                {can('products.create') && (
                  <button type="button" onClick={openCreateModal} className={btnPrimaryClass}>
                    <Plus className="h-4 w-4" />
                    Add product
                  </button>
                )}
              </>
            }
          />

          <StatusNotice kind="error" message={error} onDismiss={() => setError('')} />
          <StatusNotice kind="success" message={notice} onDismiss={() => setNotice('')} />

          {/* Filter Toolbar */}
          <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#94A3B8]" />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search name, SKU, barcode, variant..."
                className={`${inputClass} pl-9`}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <SearchableSelect
                options={categoryOptions}
                value={categoryFilter}
                onChange={(nextVal) => {
                  setCategoryFilter(nextVal || 'all');
                  setPage(1);
                }}
                placeholder="All categories"
                searchPlaceholder="Search categories..."
                emptyMessage="No matching categories"
                size="sm"
                className="w-44"
                minDropdownWidth={220}
                ariaLabel="Filter by category"
              />

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#0F172A] focus:outline-none focus:border-[#1D4ED8]"
                aria-label="Sort products"
              >
                <option value="name">Sort: Name</option>
                <option value="sku">Sort: SKU</option>
                <option value="stock">Sort: Lowest stock</option>
                <option value="price">Sort: Highest price</option>
              </select>

              <div className="flex items-center gap-1 p-1 bg-[#EEF2F6] rounded-lg">
                {(['active', 'archived', 'all'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => {
                      setStatusFilter(s);
                      setPage(1);
                    }}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize cursor-pointer ${
                      statusFilter === s
                        ? 'bg-white text-[#0F172A] shadow-sm'
                        : 'text-[#475569] hover:text-[#0F172A]'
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
          ) : pageItems.length === 0 ? (
            <EmptyState
              icon={<Package className="h-5 w-5" />}
              title={products.length === 0 ? 'No products in your catalog yet' : 'No matching products'}
              description={
                products.length === 0
                  ? 'Add products with SKU, cost price, selling price, and minimum stock threshold.'
                  : 'Try adjusting your search query or filters.'
              }
              action={
                products.length === 0 && can('products.create') ? (
                  <button type="button" onClick={openCreateModal} className={btnPrimaryClass}>
                    <Plus className="h-4 w-4" />
                    Add first product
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
                      <th className="py-3 px-4">Product</th>
                      <th className="py-3 px-3">SKU</th>
                      <th className="py-3 px-3">Category</th>
                      <th className="py-3 px-3 text-right">Cost</th>
                      <th className="py-3 px-3 text-right">Price</th>
                      <th className="py-3 px-3 text-right">On hand</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {pageItems.map((p) => {
                      const stockState =
                        p.stockQty <= 0
                          ? { label: 'Out of stock', cls: 'text-red-700' }
                          : p.stockQty <= p.minStockThreshold
                          ? { label: 'Low stock', cls: 'text-amber-700' }
                          : { label: 'In stock', cls: 'text-emerald-700' };
                      return (
                        <tr key={p.id} className="hover:bg-[#F8FAFC]">
                          <td className="py-3 px-4">
                            <div className="font-medium text-[#0F172A]">{p.name}</div>
                            <div className="text-xs text-[#64748B]">
                              {[p.variantLabel, p.location, p.barcode ? `Barcode ${p.barcode}` : '']
                                .filter(Boolean)
                                .join(' · ') || p.unit}
                            </div>
                          </td>
                          <td className="py-3 px-3 font-mono text-xs text-[#334155] whitespace-nowrap">{p.sku}</td>
                          <td className="py-3 px-3 text-[#475569]">{p.category}</td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-[#475569]">
                            {formatMoney(p.costPrice, currency)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-[#0F172A]">
                            {formatMoney(p.sellingPrice, currency)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">
                            <span className="font-medium text-[#0F172A]">{formatNumber(p.stockQty)}</span>{' '}
                            <span className="text-xs text-[#64748B]">{p.unit}</span>
                          </td>
                          <td className="py-3 px-3 text-xs whitespace-nowrap">
                            {p.status === 'archived' ? (
                              <span className="text-[#64748B]">Archived</span>
                            ) : (
                              <span className={stockState.cls}>{stockState.label}</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              {can('products.update') && (
                                <button
                                  type="button"
                                  onClick={() => openEditModal(p)}
                                  className="rounded p-1.5 text-[#475569] hover:bg-[#EEF2F6] hover:text-[#0F172A] cursor-pointer"
                                  title="Edit product"
                                  aria-label={`Edit ${p.name}`}
                                >
                                  <Edit2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                              {can('products.archive') && (
                                <button
                                  type="button"
                                  onClick={() => setArchiveTarget(p)}
                                  className="rounded p-1.5 text-[#475569] hover:bg-[#EEF2F6] hover:text-[#0F172A] cursor-pointer"
                                  title={p.status === 'active' ? 'Archive product' : 'Restore product'}
                                  aria-label={p.status === 'active' ? `Archive ${p.name}` : `Restore ${p.name}`}
                                >
                                  {p.status === 'active' ? (
                                    <Archive className="h-3.5 w-3.5" />
                                  ) : (
                                    <RotateCcw className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {totalPages > 1 && (
                <div className="flex items-center justify-between border-t border-[#E2E8F0] px-4 py-3 text-xs text-[#475569]">
                  <span>
                    Showing {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, filtered.length)} of {filtered.length}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={currentPage <= 1}
                      onClick={() => setPage((p) => p - 1)}
                      className="rounded border border-[#CBD5E1] px-2.5 py-1 disabled:opacity-40 cursor-pointer"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={currentPage >= totalPages}
                      onClick={() => setPage((p) => p + 1)}
                      className="rounded border border-[#CBD5E1] px-2.5 py-1 disabled:opacity-40 cursor-pointer"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <Modal
            open={modalOpen}
            onClose={() => setModalOpen(false)}
            title={editing ? 'Edit product' : 'Add product'}
            subtitle={
              editing
                ? 'Pricing & metadata update here. Adjust stock counts via Inventory Ledger.'
                : 'SKUs are enforced unique within your business workspace.'
            }
            wide
          >
            <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className={labelClass} htmlFor="prod-name">Product name</label>
                  <input id="prod-name" required value={name} onChange={(e) => setName(e.target.value)} className={inputClass} placeholder="e.g. Heavy-Duty Wrench Set" />
                </div>
                <div>
                  <label className={labelClass} htmlFor="prod-sku">SKU (unique)</label>
                  <input
                    id="prod-sku"
                    required
                    disabled={Boolean(editing)}
                    value={sku}
                    onChange={(e) => setSku(e.target.value.toUpperCase())}
                    className={`${inputClass} font-mono disabled:bg-[#F1F5F9]`}
                    placeholder="WRN-101"
                  />
                </div>
                <div>
                  <label className={labelClass} htmlFor="prod-barcode">Barcode (optional)</label>
                  <input id="prod-barcode" value={barcode} onChange={(e) => setBarcode(e.target.value)} className={`${inputClass} font-mono`} placeholder="0123456789012" />
                </div>
                <div>
                  <label className={labelClass} htmlFor="prod-category">Category</label>
                  <input id="prod-category" required value={category} onChange={(e) => setCategory(e.target.value)} className={inputClass} placeholder="Hand Tools" />
                </div>
                <div>
                  <label className={labelClass} htmlFor="prod-variant">Variant / Packaging (optional)</label>
                  <input id="prod-variant" value={variantLabel} onChange={(e) => setVariantLabel(e.target.value)} className={inputClass} placeholder="Box of 12, Blue, Large" />
                </div>
                <div>
                  <label className={labelClass} htmlFor="prod-unit">Unit of measure</label>
                  <input id="prod-unit" required value={unit} onChange={(e) => setUnit(e.target.value)} className={inputClass} placeholder="pcs, box, kg, carton" />
                </div>
                <div>
                  <label className={labelClass} htmlFor="prod-loc">Location / Branch</label>
                  <input id="prod-loc" value={location} onChange={(e) => setLocation(e.target.value)} className={inputClass} placeholder="Main Store" />
                </div>
                <div>
                  <label className={labelClass} htmlFor="prod-cost">Purchase cost ({currency})</label>
                  <input id="prod-cost" type="number" step="0.01" min="0" required value={costPrice} onChange={(e) => setCostPrice(e.target.value)} className={`${inputClass} font-mono tabular-nums`} />
                </div>
                <div>
                  <label className={labelClass} htmlFor="prod-price">Selling price ({currency})</label>
                  <input id="prod-price" type="number" step="0.01" min="0" required value={sellingPrice} onChange={(e) => setSellingPrice(e.target.value)} className={`${inputClass} font-mono tabular-nums`} />
                </div>
                {!editing && (
                  <div>
                    <label className={labelClass} htmlFor="prod-stock">Opening stock quantity</label>
                    <input id="prod-stock" type="number" step="1" min="0" required value={stockQty} onChange={(e) => setStockQty(e.target.value)} className={`${inputClass} font-mono tabular-nums`} />
                  </div>
                )}
                <div>
                  <label className={labelClass} htmlFor="prod-min">Minimum stock alert threshold</label>
                  <input id="prod-min" type="number" step="1" min="0" required value={minStockThreshold} onChange={(e) => setMinStockThreshold(e.target.value)} className={`${inputClass} font-mono tabular-nums`} />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelClass} htmlFor="prod-desc">Description (optional)</label>
                  <textarea id="prod-desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className={inputClass} placeholder="Key specifications or handling notes" />
                </div>
              </div>
              <div className="flex justify-end gap-2.5 pt-3 border-t border-[#E2E8F0]">
                <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryClass}>Cancel</button>
                <button type="submit" disabled={saving} className={btnPrimaryClass}>
                  {saving ? 'Saving...' : editing ? 'Save changes' : 'Create product'}
                </button>
              </div>
            </form>
          </Modal>

          <ConfirmModal
            open={Boolean(archiveTarget)}
            onClose={() => setArchiveTarget(null)}
            onConfirm={() => void handleToggleArchive()}
            loading={saving}
            title={archiveTarget?.status === 'active' ? 'Archive product' : 'Restore product'}
            message={
              archiveTarget?.status === 'active'
                ? `"${archiveTarget.name}" will be hidden from new sales while preserving all historical invoices and inventory ledger movements.`
                : `"${archiveTarget?.name}" will become active and available for sales again.`
            }
            confirmLabel={archiveTarget?.status === 'active' ? 'Archive product' : 'Restore product'}
          />
        </>
      )}
    </AppShell>
  );
}
