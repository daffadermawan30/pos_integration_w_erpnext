import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
  type SortingState,
} from "@tanstack/react-table";
import {
  Banknote,
  Download,
  Printer,
  ReceiptText,
  Search,
  ShoppingBag,
  ShoppingBasket,
  Star,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ReceiptModal } from "../components/ReceiptModal";
import { api } from "../lib/api";
import { getStoredUser } from "../lib/auth";
import { posDb, type OfflineTransactionRecord } from "../lib/db";
import {
  formatHeaderClock,
  formatIDR,
  formatIDRCompact,
  formatTimeOnly,
} from "../lib/format";
import { useLiveClock } from "../lib/hooks";
import { formatPaymentMethodLabel } from "../lib/storeSettings";
import type { SyncTransaction } from "../lib/types";

const columnHelper = createColumnHelper<SyncTransaction>();
const DAY_NAMES = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

function toLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function TransactionsPage() {
  const user = getStoredUser();
  const now = useLiveClock();
  const [globalFilter, setGlobalFilter] = useState("");
  const [sorting, setSorting] = useState<SortingState>([]);
  const [offlineRows, setOfflineRows] = useState<OfflineTransactionRecord[]>([]);
  const [selectedTx, setSelectedTx] = useState<SyncTransaction | null>(null);

  useEffect(() => {
    posDb.outbox.toArray().then(setOfflineRows);
  }, []);

  const txQuery = useQuery({
    queryKey: ["transactions"],
    queryFn: api.getTransactions,
  });

  const combinedData = useMemo<SyncTransaction[]>(() => {
    const mappedOffline: SyncTransaction[] = offlineRows.map((o, idx) => ({
      id: -1 - idx,
      client_tx_id: o.client_tx_id,
      cashier_name: o.cashier_name,
      customer: o.payload.customer || "Pelanggan Umum",
      payment_method: o.payload.payment_method,
      total_qty: o.total_qty,
      grand_total: o.grand_total,
      paid_amount: o.payload.paid_amount,
      change_amount: Math.max(0, o.payload.paid_amount - o.grand_total),
      items: o.payload.items,
      sync_status: "OFFLINE_PENDING",
      erpnext_invoice_name: null,
      error_message: o.error_message || null,
      erpnext_mode: "offline",
      created_at: o.created_at,
    }));
    return [...mappedOffline, ...(txQuery.data ?? [])];
  }, [offlineRows, txQuery.data]);

  // Compute live KPIs + 7-day sales chart from real transaction data
  const metrics = useMemo(() => {
    const todayKey = toLocalDateKey(new Date());
    const txLocalKey = (iso: string) => {
      const parsed = new Date(iso);
      return Number.isNaN(parsed.getTime()) ? iso.slice(0, 10) : toLocalDateKey(parsed);
    };
    const todayTxs = combinedData.filter((t) => txLocalKey(t.created_at) === todayKey);
    const activeSet = todayTxs.length > 0 ? todayTxs : combinedData;
    const todaySales = activeSet.reduce((s, t) => s + t.grand_total, 0);
    const totalCount = combinedData.length;
    const pendingSyncCount = combinedData.filter(
      (t) => t.sync_status !== "SYNCED"
    ).length;
    const avgTicket =
      activeSet.length > 0 ? Math.round(todaySales / activeSet.length) : 0;

    // Top selling product
    const qtyByItem = new Map<string, { name: string; qty: number }>();
    for (const tx of combinedData) {
      for (const it of tx.items) {
        const prev = qtyByItem.get(it.item_code) ?? { name: it.item_name, qty: 0 };
        prev.qty += it.qty;
        qtyByItem.set(it.item_code, prev);
      }
    }
    let topProduct = { name: "Belum ada penjualan", qty: 0 };
    for (const val of qtyByItem.values()) {
      if (val.qty > topProduct.qty) topProduct = val;
    }

    // 7-day buckets (local date)
    const buckets: Array<{ dateKey: string; label: string; total: number; isToday: boolean }> = [];
    for (let offset = 6; offset >= 0; offset -= 1) {
      const d = new Date();
      d.setDate(d.getDate() - offset);
      const key = toLocalDateKey(d);
      buckets.push({
        dateKey: key,
        label: DAY_NAMES[d.getDay()],
        total: 0,
        isToday: offset === 0,
      });
    }
    const bucketMap = new Map(buckets.map((b) => [b.dateKey, b]));
    for (const tx of combinedData) {
      const key = txLocalKey(tx.created_at);
      const bucket = bucketMap.get(key);
      if (bucket) {
        bucket.total += tx.grand_total;
      }
    }
    const total7Days = buckets.reduce((s, b) => s + b.total, 0);

    return {
      todaySales,
      isTodayOnly: todayTxs.length > 0,
      totalCount,
      pendingSyncCount,
      avgTicket,
      topProduct,
      chartData: buckets,
      total7Days,
    };
  }, [combinedData]);

  const columns = useMemo(
    () => [
      columnHelper.accessor("created_at", {
        header: "Waktu",
        cell: (info) => (
          <span className="font-mono text-[13px] font-medium text-on-surface tabular-nums">
            {formatTimeOnly(info.getValue())}
          </span>
        ),
      }),
      columnHelper.accessor("erpnext_invoice_name", {
        header: "No. Faktur",
        cell: ({ row }) => (
          <span className="font-mono text-[13px] font-medium text-on-surface">
            {row.original.erpnext_invoice_name || row.original.client_tx_id.slice(0, 16)}
          </span>
        ),
      }),
      columnHelper.accessor("cashier_name", {
        header: "Kasir",
        cell: (info) => (
          <span className="text-sm text-on-surface">{info.getValue().split(" ")[0]}</span>
        ),
      }),
      columnHelper.accessor("payment_method", {
        header: "Metode Pembayaran",
        cell: (info) => (
          <span className="text-sm text-on-surface">
            {formatPaymentMethodLabel(info.getValue())}
          </span>
        ),
      }),
      columnHelper.accessor("grand_total", {
        header: () => <span className="block text-right">Total</span>,
        cell: (info) => (
          <span className="block text-right text-sm font-semibold text-on-surface tabular-nums">
            {formatIDR(info.getValue())}
          </span>
        ),
      }),
      columnHelper.accessor("sync_status", {
        header: "Status Sinkron",
        cell: (info) => {
          const v = info.getValue();
          if (v === "SYNCED") {
            return (
              <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-success-container text-on-success-container text-xs font-semibold">
                Tersinkron
              </span>
            );
          }
          if (v === "OFFLINE_PENDING") {
            return (
              <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-warning-container text-on-warning-container text-xs font-semibold">
                Menunggu
              </span>
            );
          }
          return (
            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-error-container text-on-error-container text-xs font-semibold">
              Gagal
            </span>
          );
        },
      }),
      columnHelper.display({
        id: "actions",
        header: () => <span className="block text-right">Struk</span>,
        cell: ({ row }) => (
          <div className="text-right">
            <button
              type="button"
              onClick={() => setSelectedTx(row.original)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold text-primary hover:bg-primary-tint transition-colors duration-100 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Struk</span>
            </button>
          </div>
        ),
      }),
    ],
    []
  );

  const table = useReactTable({
    data: combinedData,
    columns,
    state: { globalFilter, sorting },
    onGlobalFilterChange: setGlobalFilter,
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  const exportCsv = () => {
    const header = "waktu,erpnext_invoice,pelanggan,kasir,metode_bayar,total,status\n";
    const body = combinedData
      .map(
        (t) =>
          `"${t.created_at}","${t.erpnext_invoice_name ?? t.client_tx_id}","${t.customer}","${t.cashier_name}","${t.payment_method}",${t.grand_total},"${t.sync_status}"`
      )
      .join("\n");
    const blob = new Blob([header + body], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `rekap-pos-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex-1 flex flex-col min-w-0">
      {/* Top Bar (Matches DashboardAdmin.html) */}
      <header className="sticky top-0 z-10 h-16 bg-surface-lowest border-b border-outline-variant px-6 flex items-center justify-between gap-4">
        <h1 className="text-xl font-bold text-on-surface">
          {user?.role === "sys_admin" ? "Dashboard Admin POS" : "Riwayat Transaksi Kasir"}
        </h1>
        <div className="flex items-center gap-3">
          <div className="hidden md:block px-3 py-1.5 rounded-md bg-surface-low">
            <span className="font-mono text-[13px] font-medium text-on-surface tabular-nums">
              {formatHeaderClock(now)}
            </span>
          </div>
          <Link
            to="/pos"
            className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-md bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold shadow-sm transition-colors duration-100"
          >
            <ShoppingBag className="h-4 w-4" />
            <span>Buka Layar Kasir</span>
          </Link>
        </div>
      </header>

      <main className="p-6 flex flex-col gap-6">
        {/* 4 Stat Cards */}
        <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
          <article className="h-full rounded-lg bg-surface-lowest border border-outline-variant p-5 shadow-sm flex flex-col justify-between gap-3">
            <header className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-on-surface-variant">
                {metrics.isTodayOnly ? "Penjualan Hari Ini" : "Total Penjualan Tercatat"}
              </h2>
              <Banknote className="h-5 w-5 text-primary" />
            </header>
            <div>
              <p className="text-2xl font-bold text-on-surface tabular-nums">
                {formatIDR(metrics.todaySales)}
              </p>
              <p className="text-sm text-success mt-1">
                {metrics.isTodayOnly
                  ? "Data real-time kasir hari ini"
                  : "Akumulasi transaksi aktif"}
              </p>
            </div>
          </article>

          <article className="h-full rounded-lg bg-surface-lowest border border-outline-variant p-5 shadow-sm flex flex-col justify-between gap-3">
            <header className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-on-surface-variant">Total Transaksi</h2>
              <ReceiptText className="h-5 w-5 text-primary" />
            </header>
            <div>
              <p className="text-2xl font-bold text-on-surface tabular-nums">
                {metrics.totalCount}
              </p>
              <p
                className={`text-sm mt-1 ${
                  metrics.pendingSyncCount > 0 ? "text-warning" : "text-success"
                }`}
              >
                {metrics.pendingSyncCount > 0
                  ? `${metrics.pendingSyncCount} transaksi menunggu sinkronisasi`
                  : "Semua transaksi tersinkron ERPNext"}
              </p>
            </div>
          </article>

          <article className="h-full rounded-lg bg-surface-lowest border border-outline-variant p-5 shadow-sm flex flex-col justify-between gap-3">
            <header className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-on-surface-variant">Rata-rata Belanja</h2>
              <ShoppingBasket className="h-5 w-5 text-primary" />
            </header>
            <div>
              <p className="text-2xl font-bold text-on-surface tabular-nums">
                {formatIDR(metrics.avgTicket)}
              </p>
              <p className="text-sm text-on-surface-variant mt-1">Rata-rata nominal per struk</p>
            </div>
          </article>

          <article className="h-full rounded-lg bg-surface-lowest border border-outline-variant p-5 shadow-sm flex flex-col justify-between gap-3">
            <header className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-on-surface-variant">Produk Terlaris</h2>
              <Star className="h-5 w-5 text-primary" />
            </header>
            <div>
              <p className="text-lg font-bold text-on-surface leading-snug line-clamp-1">
                {metrics.topProduct.name}
              </p>
              <p className="text-sm text-on-surface-variant mt-1 tabular-nums">
                {metrics.topProduct.qty > 0
                  ? `${metrics.topProduct.qty} terjual`
                  : "Lakukan transaksi di Kasir"}
              </p>
            </div>
          </article>
        </section>

        {/* 7-Day Sales Chart */}
        <section className="rounded-lg bg-surface-lowest border border-outline-variant p-5 shadow-sm flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-on-surface">Tren Penjualan 7 Hari Terakhir</h2>
              <p className="text-sm text-on-surface-variant">
                Total omzet harian dalam Rupiah (7 hari berjalan)
              </p>
            </div>
            <span className="px-3 py-1.5 rounded-full bg-primary-tint text-on-primary-tint text-xs font-semibold tabular-nums">
              Total 7 Hari: {formatIDR(metrics.total7Days)}
            </span>
          </div>

          <div className="w-full h-60">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={metrics.chartData} margin={{ top: 12, right: 16, left: 4, bottom: 4 }}>
                <CartesianGrid strokeDasharray="4 4" stroke="#E2E0DA" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "#3E4948", fontSize: 12, fontWeight: 600 }}
                  axisLine={{ stroke: "#C9CECD" }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: "#3E4948", fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => (v === 0 ? "0" : formatIDRCompact(Number(v)))}
                />
                <Tooltip
                  formatter={(value: number | string) => [formatIDR(Number(value)), "Omzet"]}
                  contentStyle={{
                    borderRadius: "12px",
                    border: "1px solid #C9CECD",
                    backgroundColor: "#FFFFFF",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="total" radius={[8, 8, 0, 0]} maxBarSize={56}>
                  {metrics.chartData.map((entry, idx) => (
                    <Cell
                      key={entry.dateKey}
                      fill={
                        entry.isToday
                          ? "#005454"
                          : idx >= 4
                          ? "#0D6E6E"
                          : "#CAE9E8"
                      }
                    />
                  ))}
                </Bar>
                <Line
                  type="monotone"
                  dataKey="total"
                  stroke="#005454"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: "#005454", stroke: "#FFFFFF", strokeWidth: 2 }}
                  activeDot={{ r: 6 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Transaksi Terakhir Table */}
        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-bold text-on-surface">Transaksi Terakhir</h2>
            <div className="flex items-center gap-2.5">
              <div className="relative">
                <Search className="h-4 w-4 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={globalFilter}
                  onChange={(e) => setGlobalFilter(e.target.value)}
                  placeholder="Cari no. faktur / kasir..."
                  className="min-h-[40px] pl-9 pr-3 py-2 text-sm rounded-md bg-surface-lowest border border-outline-variant text-on-surface focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                />
              </div>
              {user?.role === "sys_admin" && (
                <button
                  type="button"
                  onClick={exportCsv}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-md bg-surface-lowest border border-outline-variant hover:bg-surface-low text-on-surface text-xs font-semibold transition-colors duration-100 cursor-pointer"
                >
                  <Download className="h-4 w-4" />
                  <span>Export CSV</span>
                </button>
              )}
            </div>
          </div>

          <div className="w-full rounded-lg bg-surface-lowest border border-outline-variant overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-low border-b border-outline-variant">
                  {table.getHeaderGroups().map((hg) => (
                    <tr key={hg.id}>
                      {hg.headers.map((header) => (
                        <th
                          key={header.id}
                          onClick={header.column.getToggleSortingHandler()}
                          className="px-5 py-3.5 text-xs font-semibold text-on-surface-variant cursor-pointer select-none"
                        >
                          {flexRender(header.column.columnDef.header, header.getContext())}
                        </th>
                      ))}
                    </tr>
                  ))}
                </thead>
                <tbody className="divide-y divide-outline-variant">
                  {table.getRowModel().rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={columns.length}
                        className="px-5 py-10 text-center text-sm text-on-surface-variant"
                      >
                        Belum ada transaksi POS. Lakukan checkout di menu Kasir.
                      </td>
                    </tr>
                  ) : (
                    table.getRowModel().rows.map((row) => (
                      <tr
                        key={row.id}
                        className="hover:bg-surface-low transition-colors duration-100"
                      >
                        {row.getVisibleCells().map((cell) => (
                          <td key={cell.id} className="px-5 py-3.5">
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </main>

      <ReceiptModal
        transaction={selectedTx}
        onClose={() => setSelectedTx(null)}
        backLabel="Kembali ke Dashboard"
      />
    </div>
  );
}
