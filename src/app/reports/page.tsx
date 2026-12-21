'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart3, Download, Printer } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/components/AuthProvider';
import {
  fetchCollection,
  type Customer,
  type Expense,
  type Payment,
  type Product,
  type Purchase,
  type Sale,
  type Supplier,
} from '@/lib/businessService';
import { parseFriendlyError } from '@/lib/firestoreErrors';
import {
  downloadCsv,
  formatMoney,
  formatNumber,
  formatShortDate,
  getDateRange,
  isDateInRange,
  todayISO,
  type DatePreset,
} from '@/lib/format';
import {
  AccessDenied,
  PageHeader,
  StatusNotice,
  TableSkeleton,
  btnSecondaryClass,
  inputClass,
} from '@/components/ui/DataPrimitives';

type ReportTab = 'pnl' | 'products' | 'customers' | 'suppliers' | 'payments';

export default function ReportsPage() {
  const { activeBusiness, can } = useAuth();
  const currency = activeBusiness?.currency || 'USD';

  const [tab, setTab] = useState<ReportTab>('pnl');
  const [preset, setPreset] = useState<DatePreset>('this_month');
  const [customStart, setCustomStart] = useState(todayISO());
  const [customEnd, setCustomEnd] = useState(todayISO());

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [sales, setSales] = useState<Sale[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);

  const loadData = useCallback(async () => {
    if (!activeBusiness || !can('reports.view')) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [s, e, p, c, sup, po, pay] = await Promise.all([
        fetchCollection<Sale>(activeBusiness.id, 'sales', 400, 'createdAt'),
        fetchCollection<Expense>(activeBusiness.id, 'expenses', 400, 'createdAt'),
        fetchCollection<Product>(activeBusiness.id, 'products', 400),
        fetchCollection<Customer>(activeBusiness.id, 'customers', 300),
        fetchCollection<Supplier>(activeBusiness.id, 'suppliers', 300),
        fetchCollection<Purchase>(activeBusiness.id, 'purchases', 300, 'createdAt'),
        fetchCollection<Payment>(activeBusiness.id, 'payments', 400, 'createdAt'),
      ]);
      setSales(s);
      setExpenses(e);
      setProducts(p);
      setCustomers(c);
      setSuppliers(sup);
      setPurchases(po);
      setPayments(pay);
    } catch (err) {
      setError(parseFriendlyError(err, 'Failed to load financial reports.'));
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

  const report = useMemo(() => {
    const periodSales = sales.filter(
      (s) => s.status === 'completed' && isDateInRange(s.saleDate, range.start, range.end)
    );
    const periodExpenses = expenses.filter(
      (e) => e.status === 'recorded' && isDateInRange(e.expenseDate, range.start, range.end)
    );
    const periodPayments = payments.filter((p) => isDateInRange(p.paymentDate, range.start, range.end));

    const netSalesBeforeTax = periodSales.reduce((s, x) => s + (x.subtotal - x.discountTotal), 0);
    const taxCollected = periodSales.reduce((s, x) => s + x.taxAmount, 0);
    const billedRevenue = periodSales.reduce((s, x) => s + x.totalAmount, 0);
    const amountCollectedOnSales = periodSales.reduce((s, x) => s + x.amountPaid, 0);
    const outstandingReceivables = sales
      .filter((s) => s.status === 'completed')
      .reduce((s, x) => s + Math.max(0, x.balanceDue), 0);
    const cogsTotal = periodSales.reduce((s, x) => s + x.cogsTotal, 0);
    const grossProfit = netSalesBeforeTax - cogsTotal;
    const operatingExpenses = periodExpenses.reduce((s, x) => s + x.amount, 0);
    const netProfit = grossProfit - operatingExpenses;

    const grossMargin = netSalesBeforeTax > 0 ? (grossProfit / netSalesBeforeTax) * 100 : 0;
    const netMargin = netSalesBeforeTax > 0 ? (netProfit / netSalesBeforeTax) * 100 : 0;

    const expenseByCat = new Map<string, number>();
    for (const ex of periodExpenses) {
      expenseByCat.set(ex.category, (expenseByCat.get(ex.category) || 0) + ex.amount);
    }

    const productMap = new Map<string, { name: string; sku: string; qty: number; revenue: number; cogs: number; profit: number }>();
    for (const s of periodSales) {
      for (const it of s.items) {
        const cur = productMap.get(it.productId) || { name: it.productName, sku: it.sku, qty: 0, revenue: 0, cogs: 0, profit: 0 };
        const lineCogs = it.unitCost * it.qty;
        cur.qty += it.qty;
        cur.revenue += it.lineTotal;
        cur.cogs += lineCogs;
        cur.profit += it.lineTotal - lineCogs;
        productMap.set(it.productId, cur);
      }
    }

    const invCostValue = products
      .filter((p) => p.status === 'active')
      .reduce((s, p) => s + Math.max(0, p.stockQty) * p.costPrice, 0);
    const totalPayables = purchases
      .filter((p) => p.status !== 'cancelled')
      .reduce((s, p) => s + Math.max(0, p.balanceDue), 0);

    return {
      salesCount: periodSales.length,
      netSalesBeforeTax,
      taxCollected,
      billedRevenue,
      amountCollectedOnSales,
      outstandingReceivables,
      cogsTotal,
      grossProfit,
      grossMargin,
      operatingExpenses,
      netProfit,
      netMargin,
      invCostValue,
      totalPayables,
      expenseByCat: Array.from(expenseByCat.entries()).sort((a, b) => b[1] - a[1]),
      productPerf: Array.from(productMap.values()).sort((a, b) => b.revenue - a.revenue),
      periodPayments,
      inflows: periodPayments.filter((p) => p.direction === 'inflow').reduce((s, p) => s + p.amount, 0),
      outflows: periodPayments.filter((p) => p.direction === 'outflow').reduce((s, p) => s + p.amount, 0),
    };
  }, [sales, expenses, products, purchases, payments, range]);

  function exportCurrentReport() {
    if (tab === 'pnl') {
      downloadCsv(`invman-pnl-${range.start}-to-${range.end}.csv`, ['Metric', 'Amount'], [
        ['Net Sales Revenue (excl. tax)', report.netSalesBeforeTax.toFixed(2)],
        ['Tax Collected', report.taxCollected.toFixed(2)],
        ['Total Billed Revenue', report.billedRevenue.toFixed(2)],
        ['Cost of Goods Sold (COGS)', report.cogsTotal.toFixed(2)],
        ['Gross Profit', report.grossProfit.toFixed(2)],
        ['Operating Expenses', report.operatingExpenses.toFixed(2)],
        ['Net Profit', report.netProfit.toFixed(2)],
        ['Outstanding Receivables (All-Time)', report.outstandingReceivables.toFixed(2)],
        ['Outstanding Supplier Payables (All-Time)', report.totalPayables.toFixed(2)],
      ]);
    } else if (tab === 'products') {
      downloadCsv(
        `invman-product-performance-${range.start}.csv`,
        ['Product', 'SKU', 'Units Sold', 'Revenue', 'COGS', 'Gross Profit'],
        report.productPerf.map((p) => [p.name, p.sku, p.qty, p.revenue.toFixed(2), p.cogs.toFixed(2), p.profit.toFixed(2)])
      );
    } else if (tab === 'customers') {
      downloadCsv(
        `invman-customers-report.csv`,
        ['Customer', 'Total Purchases', 'Total Paid', 'Outstanding Balance'],
        customers.map((c) => [c.name, c.totalPurchases.toFixed(2), c.totalPaid.toFixed(2), c.outstandingBalance.toFixed(2)])
      );
    } else if (tab === 'suppliers') {
      downloadCsv(
        `invman-suppliers-report.csv`,
        ['Supplier', 'Total Ordered', 'Total Paid', 'Payable Balance'],
        suppliers.map((s) => [s.name, s.totalPurchases.toFixed(2), s.totalPaid.toFixed(2), s.outstandingBalance.toFixed(2)])
      );
    } else {
      downloadCsv(
        `invman-payments-${range.start}.csv`,
        ['Date', 'Direction', 'Reference', 'Party', 'Method', 'Amount', 'Recorded By'],
        report.periodPayments.map((p) => [p.paymentDate, p.direction, p.referenceNumber, p.partyName, p.method, p.amount.toFixed(2), p.recordedByName])
      );
    }
  }

  return (
    <AppShell>
      {!can('reports.view') ? (
        <AccessDenied permissionLabel="view financial reports" />
      ) : (
        <>
          <PageHeader
            title="Financial Reports"
            subtitle={`${formatShortDate(range.start)} to ${formatShortDate(range.end)} · Revenue, COGS, gross profit, operating expenses, and net profit`}
            actions={
              <>
                <button type="button" onClick={exportCurrentReport} className={btnSecondaryClass}>
                  <Download className="h-4 w-4" /> Export CSV
                </button>
                <button type="button" onClick={() => window.print()} className={btnSecondaryClass}>
                  <Printer className="h-4 w-4" /> Print report
                </button>
              </>
            }
          />

          <StatusNotice kind="error" message={error} onDismiss={() => setError('')} />

          {/* Filters */}
          <div className="mb-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 no-print">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EEF2F6] rounded-lg w-fit">
              {([
                ['pnl', 'Profit & Loss'],
                ['products', 'Products'],
                ['customers', 'Customers'],
                ['suppliers', 'Suppliers'],
                ['payments', 'Payments'],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                    tab === id ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={preset}
                onChange={(e) => setPreset(e.target.value as DatePreset)}
                className="rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#0F172A]"
              >
                <option value="today">Today</option>
                <option value="last_7">Last 7 days</option>
                <option value="last_30">Last 30 days</option>
                <option value="this_month">This month</option>
                <option value="prev_month">Previous month</option>
                <option value="all">All time</option>
                <option value="custom">Custom range</option>
              </select>
              {preset === 'custom' && (
                <>
                  <input type="date" value={customStart} onChange={(e) => setCustomStart(e.target.value)} className={`${inputClass} w-auto`} />
                  <input type="date" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} className={`${inputClass} w-auto`} />
                </>
              )}
            </div>
          </div>

          {loading ? (
            <TableSkeleton rows={7} cols={3} />
          ) : tab === 'pnl' ? (
            <div className="space-y-6 print-only-full">
              <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center gap-2">
                  <BarChart3 className="h-4 w-4 text-[#1D4ED8]" />
                  <h2 className="text-sm font-semibold text-[#0F172A]">Income Statement (Accrual basis from completed sales)</h2>
                </div>
                <div className="divide-y divide-[#F1F5F9] text-sm">
                  <div className="flex justify-between px-6 py-3"><span className="text-[#334155]">Net sales revenue (excl. tax, after discounts)</span><span className="font-mono tabular-nums font-medium">{formatMoney(report.netSalesBeforeTax, currency)}</span></div>
                  <div className="flex justify-between px-6 py-3"><span className="text-[#64748B]">Tax collected on sales (pass-through)</span><span className="font-mono tabular-nums text-[#64748B]">{formatMoney(report.taxCollected, currency)}</span></div>
                  <div className="flex justify-between px-6 py-3 bg-[#F8FAFC]"><span className="font-medium text-[#0F172A]">Total billed sales revenue ({report.salesCount} invoices)</span><span className="font-mono tabular-nums font-semibold">{formatMoney(report.billedRevenue, currency)}</span></div>
                  <div className="flex justify-between px-6 py-3"><span className="text-[#334155]">Less: Cost of goods sold (COGS)</span><span className="font-mono tabular-nums text-red-700">-{formatMoney(report.cogsTotal, currency)}</span></div>
                  <div className="flex justify-between px-6 py-3 bg-[#F8FAFC]">
                    <span className="font-semibold text-[#0F172A]">Gross profit ({report.grossMargin.toFixed(1)}% margin)</span>
                    <span className="font-mono tabular-nums font-semibold text-[#0F172A]">{formatMoney(report.grossProfit, currency)}</span>
                  </div>
                  <div className="flex justify-between px-6 py-3"><span className="text-[#334155]">Less: Operating expenses</span><span className="font-mono tabular-nums text-red-700">-{formatMoney(report.operatingExpenses, currency)}</span></div>
                  <div className="flex justify-between px-6 py-4 bg-[#0F172A] text-white">
                    <span className="font-semibold">Net profit ({report.netMargin.toFixed(1)}% margin)</span>
                    <span className="font-mono tabular-nums font-semibold">{formatMoney(report.netProfit, currency)}</span>
                  </div>
                </div>
              </div>

              <div className="grid md:grid-cols-2 gap-6">
                <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-[#E2E8F0] text-sm font-semibold text-[#0F172A]">Balance &amp; cash snapshot</div>
                  <div className="divide-y divide-[#F1F5F9] text-sm">
                    <div className="flex justify-between px-5 py-3"><span className="text-[#475569]">Collected on period sales</span><span className="font-mono tabular-nums text-emerald-700">{formatMoney(report.amountCollectedOnSales, currency)}</span></div>
                    <div className="flex justify-between px-5 py-3"><span className="text-[#475569]">Customer receivables (all-time open)</span><span className="font-mono tabular-nums">{formatMoney(report.outstandingReceivables, currency)}</span></div>
                    <div className="flex justify-between px-5 py-3"><span className="text-[#475569]">Supplier payables (all-time open)</span><span className="font-mono tabular-nums">{formatMoney(report.totalPayables, currency)}</span></div>
                    <div className="flex justify-between px-5 py-3"><span className="text-[#475569]">Current inventory valuation (cost)</span><span className="font-mono tabular-nums">{formatMoney(report.invCostValue, currency)}</span></div>
                  </div>
                </div>

                <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-[#E2E8F0] text-sm font-semibold text-[#0F172A]">Expenses by category</div>
                  {report.expenseByCat.length === 0 ? (
                    <div className="p-5 text-sm text-[#64748B]">No expenses recorded in this period.</div>
                  ) : (
                    <div className="divide-y divide-[#F1F5F9] text-sm">
                      {report.expenseByCat.map(([cat, amt]) => (
                        <div key={cat} className="flex justify-between px-5 py-3">
                          <span className="text-[#334155]">{cat}</span>
                          <span className="font-mono tabular-nums font-medium">{formatMoney(amt, currency)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <p className="text-xs text-[#64748B]">
                Note: COGS uses the product purchase cost snapshot stored at the time of each sale. Gross profit excludes sales tax and order-level discounts are deducted prior to tax calculation.
              </p>
            </div>
          ) : tab === 'products' ? (
            <div className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-left text-xs font-medium text-[#475569]">
                      <th className="py-3 px-4">Product</th>
                      <th className="py-3 px-3">SKU</th>
                      <th className="py-3 px-3 text-right">Units sold</th>
                      <th className="py-3 px-3 text-right">Revenue</th>
                      <th className="py-3 px-3 text-right">COGS</th>
                      <th className="py-3 px-4 text-right">Gross profit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {report.productPerf.length === 0 ? (
                      <tr><td colSpan={6} className="py-8 text-center text-[#64748B]">No product sales in this period.</td></tr>
                    ) : report.productPerf.map((p) => (
                      <tr key={p.sku} className="hover:bg-[#F8FAFC]">
                        <td className="py-3 px-4 font-medium text-[#0F172A]">{p.name}</td>
                        <td className="py-3 px-3 font-mono text-xs text-[#64748B]">{p.sku}</td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">{formatNumber(p.qty)}</td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">{formatMoney(p.revenue, currency)}</td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#64748B]">{formatMoney(p.cogs, currency)}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-emerald-700">{formatMoney(p.profit, currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : tab === 'customers' ? (
            <div className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-left text-xs font-medium text-[#475569]">
                      <th className="py-3 px-4">Customer</th>
                      <th className="py-3 px-3 text-right">Total purchases</th>
                      <th className="py-3 px-3 text-right">Total paid</th>
                      <th className="py-3 px-4 text-right">Outstanding balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {customers.map((c) => (
                      <tr key={c.id} className="hover:bg-[#F8FAFC]">
                        <td className="py-3 px-4 font-medium text-[#0F172A]">{c.name}</td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">{formatMoney(c.totalPurchases, currency)}</td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-700">{formatMoney(c.totalPaid, currency)}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-medium">{formatMoney(c.outstandingBalance, currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : tab === 'suppliers' ? (
            <div className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-left text-xs font-medium text-[#475569]">
                      <th className="py-3 px-4">Supplier</th>
                      <th className="py-3 px-3 text-right">Total ordered</th>
                      <th className="py-3 px-3 text-right">Total paid</th>
                      <th className="py-3 px-4 text-right">Payable balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {suppliers.map((s) => (
                      <tr key={s.id} className="hover:bg-[#F8FAFC]">
                        <td className="py-3 px-4 font-medium text-[#0F172A]">{s.name}</td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">{formatMoney(s.totalPurchases, currency)}</td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-700">{formatMoney(s.totalPaid, currency)}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-medium">{formatMoney(s.outstandingBalance, currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="bg-white border border-[#E2E8F0] rounded-xl p-4">
                  <div className="text-xs text-[#64748B]">Customer inflows (period)</div>
                  <div className="text-xl font-mono font-semibold text-emerald-700 mt-1 tabular-nums">{formatMoney(report.inflows, currency)}</div>
                </div>
                <div className="bg-white border border-[#E2E8F0] rounded-xl p-4">
                  <div className="text-xs text-[#64748B]">Supplier outflows (period)</div>
                  <div className="text-xl font-mono font-semibold text-[#0F172A] mt-1 tabular-nums">{formatMoney(report.outflows, currency)}</div>
                </div>
              </div>
              <div className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-left text-xs font-medium text-[#475569]">
                        <th className="py-3 px-4">Date</th>
                        <th className="py-3 px-3">Ref</th>
                        <th className="py-3 px-3">Party</th>
                        <th className="py-3 px-3">Type / Method</th>
                        <th className="py-3 px-4 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F5F9]">
                      {report.periodPayments.map((p) => (
                        <tr key={p.id}>
                          <td className="py-3 px-4 text-xs text-[#475569]">{formatShortDate(p.paymentDate)}</td>
                          <td className="py-3 px-3 font-mono text-xs">{p.referenceNumber}</td>
                          <td className="py-3 px-3">{p.partyName}</td>
                          <td className="py-3 px-3 text-xs capitalize text-[#64748B]">{p.direction} · {p.method}</td>
                          <td className={`py-3 px-4 text-right font-mono tabular-nums font-medium ${p.direction === 'inflow' ? 'text-emerald-700' : 'text-[#0F172A]'}`}>
                            {p.direction === 'inflow' ? '+' : '-'}{formatMoney(p.amount, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </AppShell>
  );
}
