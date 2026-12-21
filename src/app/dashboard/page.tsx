'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  ComposedChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { Package, ShoppingCart, ArrowRight } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/components/AuthProvider';
import { useTheme } from '@/components/ThemeProvider';
import {
  fetchCollection,
  type Expense,
  type InventoryMovement,
  type Product,
  type Purchase,
  type Sale,
} from '@/lib/businessService';
import { parseFriendlyError } from '@/lib/firestoreErrors';
import {
  formatMoney,
  formatNumber,
  formatShortDate,
  formatTimestamp,
  getDateRange,
  isDateInRange,
  todayISO,
  type DatePreset,
} from '@/lib/format';
import {
  EmptyState,
  PageHeader,
  StatusNotice,
  TableSkeleton,
  btnPrimaryClass,
  btnSecondaryClass,
  inputClass,
} from '@/components/ui/DataPrimitives';

const PRESETS: { id: DatePreset; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'last_7', label: '7 days' },
  { id: 'last_30', label: '30 days' },
  { id: 'this_month', label: 'This month' },
  { id: 'prev_month', label: 'Last month' },
  { id: 'custom', label: 'Custom' },
];

const PAYMENT_COLORS = ['#1D4ED8', '#0EA5E9', '#10B981', '#F59E0B', '#64748B'];
const HEALTH_COLORS = ['#10B981', '#F59E0B', '#EF4444'];

export default function DashboardPage() {
  const { activeBusiness, can } = useAuth();
  const { isDark } = useTheme();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [preset, setPreset] = useState<DatePreset>('last_30');
  const [customStart, setCustomStart] = useState(todayISO());
  const [customEnd, setCustomEnd] = useState(todayISO());

  const [products, setProducts] = useState<Product[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [movements, setMovements] = useState<InventoryMovement[]>([]);

  const currency = activeBusiness?.currency || 'USD';

  const loadData = useCallback(async () => {
    if (!activeBusiness) return;
    setLoading(true);
    setError('');
    try {
      const [prodData, salesData, purchData, expData, movData] = await Promise.all([
        can('products.view') || can('inventory.view') || can('sales.create')
          ? fetchCollection<Product>(activeBusiness.id, 'products', 300)
          : Promise.resolve([]),
        can('sales.view') || can('reports.view')
          ? fetchCollection<Sale>(activeBusiness.id, 'sales', 300, 'createdAt')
          : Promise.resolve([]),
        can('purchases.view') || can('reports.view')
          ? fetchCollection<Purchase>(activeBusiness.id, 'purchases', 200, 'createdAt')
          : Promise.resolve([]),
        can('expenses.view') || can('reports.view')
          ? fetchCollection<Expense>(activeBusiness.id, 'expenses', 200, 'createdAt')
          : Promise.resolve([]),
        can('inventory.view') || can('reports.view')
          ? fetchCollection<InventoryMovement>(activeBusiness.id, 'inventoryMovements', 30, 'createdAt')
          : Promise.resolve([]),
      ]);
      setProducts(prodData);
      setSales(salesData);
      setPurchases(purchData);
      setExpenses(expData);
      setMovements(movData);
    } catch (err) {
      setError(parseFriendlyError(err, 'Could not load dashboard metrics.'));
    } finally {
      setLoading(false);
    }
  }, [activeBusiness, can]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const range = useMemo(
    () => getDateRange(preset, customStart, customEnd),
    [preset, customStart, customEnd]
  );

  const metrics = useMemo(() => {
    const activeProducts = products.filter((p) => p.status === 'active');
    const inStockCount = activeProducts.filter((p) => p.stockQty > p.minStockThreshold).length;
    const lowStockCount = activeProducts.filter(
      (p) => p.stockQty > 0 && p.stockQty <= p.minStockThreshold
    ).length;
    const outOfStockCount = activeProducts.filter((p) => p.stockQty <= 0).length;
    const inventoryValue = activeProducts.reduce(
      (sum, p) => sum + Math.max(0, p.stockQty) * p.costPrice,
      0
    );

    const periodSales = sales.filter(
      (s) => s.status === 'completed' && isDateInRange(s.saleDate, range.start, range.end)
    );
    const totalRevenue = periodSales.reduce((sum, s) => sum + s.totalAmount, 0);
    const grossProfit = periodSales.reduce((sum, s) => sum + s.grossProfit, 0);
    const receivables = sales
      .filter((s) => s.status === 'completed')
      .reduce((sum, s) => sum + Math.max(0, s.balanceDue), 0);

    const payables = purchases
      .filter((p) => p.status !== 'cancelled')
      .reduce((sum, p) => sum + Math.max(0, p.balanceDue), 0);

    const periodExpenses = expenses
      .filter((e) => e.status === 'recorded' && isDateInRange(e.expenseDate, range.start, range.end))
      .reduce((sum, e) => sum + e.amount, 0);

    const netProfit = grossProfit - periodExpenses;

    // Daily trend for chart (Revenue, Gross Profit, Expenses)
    const dayMap = new Map<string, { date: string; revenue: number; profit: number; expenses: number }>();
    for (const s of periodSales) {
      const key = s.saleDate.slice(0, 10);
      const prev = dayMap.get(key) || { date: key, revenue: 0, profit: 0, expenses: 0 };
      prev.revenue += s.totalAmount;
      prev.profit += s.grossProfit;
      dayMap.set(key, prev);
    }
    const periodExpenseItems = expenses.filter(
      (e) => e.status === 'recorded' && isDateInRange(e.expenseDate, range.start, range.end)
    );
    for (const e of periodExpenseItems) {
      const key = e.expenseDate.slice(0, 10);
      const prev = dayMap.get(key) || { date: key, revenue: 0, profit: 0, expenses: 0 };
      prev.expenses += e.amount;
      dayMap.set(key, prev);
    }
    const chartData = Array.from(dayMap.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((d) => ({
        ...d,
        label: d.date.slice(5),
        revenue: Math.round(d.revenue * 100) / 100,
        profit: Math.round(d.profit * 100) / 100,
        expenses: Math.round(d.expenses * 100) / 100,
      }));

    // Payment method breakdown
    const methodMap = new Map<string, number>();
    for (const s of periodSales) {
      const m = s.paymentMethod || 'cash';
      methodMap.set(m, (methodMap.get(m) || 0) + s.totalAmount);
    }
    const paymentMethodData = Array.from(methodMap.entries())
      .map(([name, value]) => ({
        name: name.charAt(0).toUpperCase() + name.slice(1),
        value: Math.round(value * 100) / 100,
      }))
      .sort((a, b) => b.value - a.value);

    // Inventory health breakdown
    const inventoryHealthData = [
      { name: 'In stock', value: inStockCount, color: HEALTH_COLORS[0] },
      { name: 'Low stock', value: lowStockCount, color: HEALTH_COLORS[1] },
      { name: 'Out of stock', value: outOfStockCount, color: HEALTH_COLORS[2] },
    ].filter((d) => d.value > 0);

    // Category revenue breakdown
    const productCategoryById = new Map<string, string>();
    for (const p of products) {
      productCategoryById.set(p.id, p.category || 'Uncategorized');
    }
    const catMap = new Map<string, number>();
    for (const s of periodSales) {
      for (const item of s.items) {
        const cat = productCategoryById.get(item.productId) || 'Uncategorized';
        catMap.set(cat, (catMap.get(cat) || 0) + item.lineTotal);
      }
    }
    const categoryRevenueData = Array.from(catMap.entries())
      .map(([name, value]) => ({ name, value: Math.round(value * 100) / 100 }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);

    // Best-selling products
    const productStats = new Map<string, { name: string; sku: string; qty: number; revenue: number }>();
    for (const s of periodSales) {
      for (const item of s.items) {
        const cur = productStats.get(item.productId) || {
          name: item.productName,
          sku: item.sku,
          qty: 0,
          revenue: 0,
        };
        cur.qty += item.qty;
        cur.revenue += item.lineTotal;
        productStats.set(item.productId, cur);
      }
    }
    const topProducts = Array.from(productStats.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6);

    return {
      activeProductCount: activeProducts.length,
      inStockCount,
      lowStockCount,
      outOfStockCount,
      inventoryValue,
      salesCount: periodSales.length,
      totalRevenue,
      grossProfit,
      periodExpenses,
      netProfit,
      receivables,
      payables,
      chartData,
      paymentMethodData,
      inventoryHealthData,
      categoryRevenueData,
      topProducts,
      recentSales: sales.slice(0, 6),
    };
  }, [products, sales, purchases, expenses, range]);

  const hasAnyData =
    products.length > 0 || sales.length > 0 || purchases.length > 0 || expenses.length > 0;

  return (
    <AppShell>
      <PageHeader
        title="Dashboard"
        subtitle={`Live operational figures for ${activeBusiness?.name} · ${formatShortDate(range.start)} to ${formatShortDate(range.end)}`}
        actions={
          <div className="flex items-center gap-1 p-1 bg-[#EEF2F6] rounded-lg">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPreset(p.id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  preset === p.id
                    ? 'bg-white text-[#0F172A] shadow-sm'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        }
      />

      {preset === 'custom' && (
        <div className="mb-6 flex flex-wrap items-end gap-3 rounded-xl border border-[#E2E8F0] bg-white p-4">
          <div>
            <label className="block text-xs font-medium text-[#475569] mb-1">Start date</label>
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#475569] mb-1">End date</label>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className={inputClass}
            />
          </div>
        </div>
      )}

      <StatusNotice kind="error" message={error} onDismiss={() => setError('')} />

      {loading ? (
        <div className="space-y-6">
          <TableSkeleton rows={2} cols={4} />
          <TableSkeleton rows={5} cols={4} />
        </div>
      ) : !hasAnyData ? (
        <EmptyState
          icon={<Package className="h-5 w-5" />}
          title="Your workspace is ready for its first records"
          description="Add your first products with cost and selling prices to start tracking inventory valuation, sales revenue, gross profit, and low-stock alerts."
          action={
            <div className="flex flex-wrap items-center justify-center gap-3">
              {can('products.create') && (
                <Link href="/products?new=1" className={btnPrimaryClass}>
                  Add first product
                </Link>
              )}
              {can('purchases.create') && (
                <Link href="/purchases" className={btnSecondaryClass}>
                  Register supplier
                </Link>
              )}
            </div>
          }
        />
      ) : (
        <div className="space-y-6">
          {/* Primary Financial Summary Grid (Hairline separated, single elevation) */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-[#E2E8F0] rounded-xl divide-y sm:divide-y-0 sm:grid-flow-row overflow-hidden">
            <div className="p-5 sm:border-r sm:border-b lg:border-b-0 border-[#E2E8F0]">
              <div className="text-xs font-medium text-[#64748B]">Period revenue</div>
              <div className="mt-2 text-2xl font-semibold text-[#0F172A] font-mono tabular-nums">
                {formatMoney(metrics.totalRevenue, currency)}
              </div>
              <div className="mt-1.5 text-xs text-[#64748B] tabular-nums">
                {metrics.salesCount} completed {metrics.salesCount === 1 ? 'sale' : 'sales'}
              </div>
            </div>

            <div className="p-5 lg:border-r sm:border-b lg:border-b-0 border-[#E2E8F0]">
              <div className="text-xs font-medium text-[#64748B]">Gross profit</div>
              <div className="mt-2 text-2xl font-semibold text-[#0F172A] font-mono tabular-nums">
                {formatMoney(metrics.grossProfit, currency)}
              </div>
              <div className="mt-1.5 text-xs text-[#64748B] tabular-nums">
                Expenses: {formatMoney(metrics.periodExpenses, currency)}
              </div>
            </div>

            <div className="p-5 sm:border-r border-[#E2E8F0]">
              <div className="text-xs font-medium text-[#64748B]">Net profit (after expenses)</div>
              <div
                className={`mt-2 text-2xl font-semibold font-mono tabular-nums ${
                  metrics.netProfit < 0 ? 'text-red-700' : 'text-emerald-700'
                }`}
              >
                {formatMoney(metrics.netProfit, currency)}
              </div>
              <div className="mt-1.5 text-xs text-[#64748B]">
                {metrics.netProfit < 0 ? 'Net loss for period' : 'Operating surplus'}
              </div>
            </div>

            <div className="p-5">
              <div className="text-xs font-medium text-[#64748B]">Inventory value (at cost)</div>
              <div className="mt-2 text-2xl font-semibold text-[#0F172A] font-mono tabular-nums">
                {formatMoney(metrics.inventoryValue, currency)}
              </div>
              <div className="mt-1.5 text-xs text-[#64748B] tabular-nums">
                {metrics.activeProductCount} active SKUs
              </div>
            </div>
          </section>

          {/* Operational Breakdown Strip */}
          <section className="grid grid-cols-2 lg:grid-cols-5 bg-white border border-[#E2E8F0] rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-[#E2E8F0]">
            <div className="px-5 py-4">
              <div className="text-xs text-[#64748B]">In stock</div>
              <div className="mt-1 text-lg font-semibold text-[#0F172A] font-mono tabular-nums">
                {formatNumber(metrics.inStockCount)}
              </div>
            </div>
            <div className="px-5 py-4">
              <div className="text-xs text-[#64748B]">Low stock</div>
              <div className={`mt-1 text-lg font-semibold font-mono tabular-nums ${metrics.lowStockCount > 0 ? 'text-amber-700' : 'text-[#0F172A]'}`}>
                {formatNumber(metrics.lowStockCount)}
              </div>
            </div>
            <div className="px-5 py-4">
              <div className="text-xs text-[#64748B]">Out of stock</div>
              <div className={`mt-1 text-lg font-semibold font-mono tabular-nums ${metrics.outOfStockCount > 0 ? 'text-red-700' : 'text-[#0F172A]'}`}>
                {formatNumber(metrics.outOfStockCount)}
              </div>
            </div>
            <div className="px-5 py-4">
              <div className="text-xs text-[#64748B]">Customer receivables</div>
              <div className="mt-1 text-lg font-semibold text-[#0F172A] font-mono tabular-nums">
                {formatMoney(metrics.receivables, currency)}
              </div>
            </div>
            <div className="px-5 py-4 col-span-2 lg:col-span-1">
              <div className="text-xs text-[#64748B]">Supplier payables</div>
              <div className="mt-1 text-lg font-semibold text-[#0F172A] font-mono tabular-nums">
                {formatMoney(metrics.payables, currency)}
              </div>
            </div>
          </section>

          {/* Chart & Top Products */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-xl p-5 flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-sm font-semibold text-[#0F172A]">Revenue, profit &amp; expenses</h2>
                  <p className="text-xs text-[#64748B]">Daily sales performance vs operating costs</p>
                </div>
                <div className="text-xs text-[#64748B] flex flex-wrap items-center gap-3">
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm bg-[#1D4ED8]" /> Revenue
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm bg-[#10B981]" /> Gross profit
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-0.5 w-3 bg-[#F59E0B]" /> Expenses
                  </span>
                </div>
              </div>
              {metrics.chartData.length === 0 ? (
                <div className="flex-1 min-h-[240px] flex items-center justify-center text-sm text-[#64748B]">
                  No sales or expenses recorded in this date range.
                </div>
              ) : (
                <div className="h-[260px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={metrics.chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#1F2937' : '#E2E8F0'} vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: isDark ? '#94A3B8' : '#64748B' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: isDark ? '#94A3B8' : '#64748B' }} axisLine={false} tickLine={false} width={58} />
                      <Tooltip
                        formatter={(val) => formatMoney(Number(val ?? 0), currency)}
                        contentStyle={{
                          borderRadius: '8px',
                          backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
                          border: `1px solid ${isDark ? '#334155' : '#E2E8F0'}`,
                          color: isDark ? '#F8FAFC' : '#0F172A',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="revenue" name="Revenue" fill="#1D4ED8" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="profit" name="Gross Profit" fill="#10B981" radius={[3, 3, 0, 0]} />
                      <Line type="monotone" dataKey="expenses" name="Expenses" stroke="#F59E0B" strokeWidth={2} dot={{ r: 3 }} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            <section className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-xl overflow-hidden flex flex-col">
              <div className="flex items-center justify-between px-5 py-4 border-b border-[#E2E8F0]">
                <div>
                  <h2 className="text-sm font-semibold text-[#0F172A]">Best-selling products</h2>
                  <p className="text-xs text-[#64748B]">Ranked by revenue in selected period</p>
                </div>
                <Link href="/reports" className="text-xs font-medium text-[#1D4ED8] hover:underline flex items-center gap-1 whitespace-nowrap">
                  Reports <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
              {metrics.topProducts.length === 0 ? (
                <div className="flex-1 min-h-[200px] flex items-center justify-center p-6 text-sm text-[#64748B]">
                  Sales line items will rank here once orders are recorded.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-[#F1F5F9] text-left text-xs text-[#64748B]">
                        <th className="py-2.5 px-5 font-medium">Product</th>
                        <th className="py-2.5 px-3 font-medium text-right">Qty</th>
                        <th className="py-2.5 px-5 font-medium text-right">Revenue</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F5F9]">
                      {metrics.topProducts.map((tp) => (
                        <tr key={tp.sku} className="hover:bg-[#F8FAFC]">
                          <td className="py-2.5 px-5">
                            <div className="font-medium text-[#0F172A] truncate max-w-[180px]">{tp.name}</div>
                            <div className="text-xs text-[#64748B] font-mono">{tp.sku}</div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#334155]">
                            {formatNumber(tp.qty)}
                          </td>
                          <td className="py-2.5 px-5 text-right font-mono tabular-nums font-medium text-[#0F172A]">
                            {formatMoney(tp.revenue, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>

          {/* Secondary Overview Analytics Charts */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            <section className="bg-white border border-[#E2E8F0] rounded-xl p-5 flex flex-col">
              <h2 className="text-sm font-semibold text-[#0F172A]">Sales by payment method</h2>
              <p className="text-xs text-[#64748B] mb-4">Distribution in selected period</p>
              {metrics.paymentMethodData.length === 0 ? (
                <div className="flex-1 min-h-[200px] flex items-center justify-center text-xs text-[#64748B]">
                  No sales recorded in this period.
                </div>
              ) : (
                <div className="flex flex-col items-center gap-3">
                  <div className="h-[180px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={metrics.paymentMethodData}
                          dataKey="value"
                          nameKey="name"
                          innerRadius={48}
                          outerRadius={74}
                          paddingAngle={3}
                        >
                          {metrics.paymentMethodData.map((_, idx) => (
                            <Cell key={idx} fill={PAYMENT_COLORS[idx % PAYMENT_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(val) => formatMoney(Number(val ?? 0), currency)}
                          contentStyle={{
                            borderRadius: '8px',
                            backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
                            border: `1px solid ${isDark ? '#334155' : '#E2E8F0'}`,
                            color: isDark ? '#F8FAFC' : '#0F172A',
                            fontSize: '12px',
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="w-full space-y-1.5 text-xs">
                    {metrics.paymentMethodData.map((entry, idx) => (
                      <div key={entry.name} className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2 text-[#475569]">
                          <span
                            className="h-2.5 w-2.5 rounded-sm shrink-0"
                            style={{ backgroundColor: PAYMENT_COLORS[idx % PAYMENT_COLORS.length] }}
                          />
                          {entry.name}
                        </span>
                        <span className="font-mono tabular-nums font-medium text-[#0F172A]">
                          {formatMoney(entry.value, currency)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            <section className="bg-white border border-[#E2E8F0] rounded-xl p-5 flex flex-col">
              <h2 className="text-sm font-semibold text-[#0F172A]">Inventory health</h2>
              <p className="text-xs text-[#64748B] mb-4">Active SKU stock availability</p>
              {metrics.inventoryHealthData.length === 0 ? (
                <div className="flex-1 min-h-[200px] flex items-center justify-center text-xs text-[#64748B]">
                  Add active products to view stock health.
                </div>
              ) : (
                <div className="flex flex-col items-center gap-3">
                  <div className="h-[180px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={metrics.inventoryHealthData}
                          dataKey="value"
                          nameKey="name"
                          innerRadius={48}
                          outerRadius={74}
                          paddingAngle={3}
                        >
                          {metrics.inventoryHealthData.map((entry, idx) => (
                            <Cell key={idx} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(val) => `${formatNumber(Number(val ?? 0))} SKUs`}
                          contentStyle={{
                            borderRadius: '8px',
                            backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
                            border: `1px solid ${isDark ? '#334155' : '#E2E8F0'}`,
                            color: isDark ? '#F8FAFC' : '#0F172A',
                            fontSize: '12px',
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="w-full space-y-1.5 text-xs">
                    {metrics.inventoryHealthData.map((entry) => (
                      <div key={entry.name} className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2 text-[#475569]">
                          <span
                            className="h-2.5 w-2.5 rounded-sm shrink-0"
                            style={{ backgroundColor: entry.color }}
                          />
                          {entry.name}
                        </span>
                        <span className="font-mono tabular-nums font-medium text-[#0F172A]">
                          {formatNumber(entry.value)} SKUs
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            <section className="bg-white border border-[#E2E8F0] rounded-xl p-5 flex flex-col md:col-span-2 lg:col-span-1">
              <h2 className="text-sm font-semibold text-[#0F172A]">Revenue by category</h2>
              <p className="text-xs text-[#64748B] mb-4">Top product categories</p>
              {metrics.categoryRevenueData.length === 0 ? (
                <div className="flex-1 min-h-[200px] flex items-center justify-center text-xs text-[#64748B]">
                  Category sales will plot once orders exist.
                </div>
              ) : (
                <div className="h-[220px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={metrics.categoryRevenueData}
                      layout="vertical"
                      margin={{ top: 4, right: 12, left: 8, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#1F2937' : '#E2E8F0'} horizontal={false} />
                      <XAxis type="number" tick={{ fontSize: 10, fill: isDark ? '#94A3B8' : '#64748B' }} axisLine={false} tickLine={false} />
                      <YAxis
                        type="category"
                        dataKey="name"
                        width={88}
                        tick={{ fontSize: 11, fill: isDark ? '#CBD5E1' : '#334155' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        formatter={(val) => formatMoney(Number(val ?? 0), currency)}
                        contentStyle={{
                          borderRadius: '8px',
                          backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
                          border: `1px solid ${isDark ? '#334155' : '#E2E8F0'}`,
                          color: isDark ? '#F8FAFC' : '#0F172A',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="value" name="Revenue" fill="#1D4ED8" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>
          </div>

          {/* Recent Transactions & Recent Inventory Activity */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
              <div className="flex items-center justify-between px-5 py-4 border-b border-[#E2E8F0]">
                <h2 className="text-sm font-semibold text-[#0F172A]">Recent sales</h2>
                <Link href="/sales" className="text-xs font-medium text-[#1D4ED8] hover:underline whitespace-nowrap">
                  View all
                </Link>
              </div>
              {metrics.recentSales.length === 0 ? (
                <div className="p-6 text-sm text-[#64748B] flex items-center gap-2">
                  <ShoppingCart className="h-4 w-4 text-[#94A3B8]" />
                  No sales recorded yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <tbody className="divide-y divide-[#F1F5F9]">
                      {metrics.recentSales.map((s) => (
                        <tr key={s.id} className="hover:bg-[#F8FAFC]">
                          <td className="py-3 px-5">
                            <div className="font-mono text-xs font-medium text-[#0F172A]">{s.invoiceNumber}</div>
                            <div className="text-xs text-[#64748B]">{s.customerName} · {formatShortDate(s.saleDate)}</div>
                          </td>
                          <td className="py-3 px-3 text-xs capitalize text-[#475569]">
                            {s.status !== 'completed' ? s.status : s.paymentStatus}
                          </td>
                          <td className="py-3 px-5 text-right font-mono tabular-nums font-medium text-[#0F172A]">
                            {formatMoney(s.totalAmount, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
              <div className="flex items-center justify-between px-5 py-4 border-b border-[#E2E8F0]">
                <h2 className="text-sm font-semibold text-[#0F172A]">Recent inventory activity</h2>
                <Link href="/inventory" className="text-xs font-medium text-[#1D4ED8] hover:underline whitespace-nowrap">
                  Open ledger
                </Link>
              </div>
              {movements.length === 0 ? (
                <div className="p-6 text-sm text-[#64748B]">No stock movements recorded yet.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <tbody className="divide-y divide-[#F1F5F9]">
                      {movements.slice(0, 6).map((m) => (
                        <tr key={m.id} className="hover:bg-[#F8FAFC]">
                          <td className="py-3 px-5">
                            <div className="font-medium text-[#0F172A] truncate max-w-[200px]">{m.productName}</div>
                            <div className="text-xs text-[#64748B] capitalize">
                              {m.type.replace('_', ' ')} · {m.userName} · {formatTimestamp(m.createdAt)}
                            </div>
                          </td>
                          <td
                            className={`py-3 px-5 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                              m.qtyChange > 0
                                ? 'text-emerald-700'
                                : m.qtyChange < 0
                                ? 'text-red-700'
                                : 'text-[#475569]'
                            }`}
                          >
                            {m.qtyChange > 0 ? `+${formatNumber(m.qtyChange)}` : formatNumber(m.qtyChange)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </AppShell>
  );
}
