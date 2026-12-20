import { useQuery } from "@tanstack/react-query";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
  type SortingState,
} from "@tanstack/react-table";
import { Download, Printer, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { ReceiptModal } from "../components/ReceiptModal";
import { api } from "../lib/api";
import { getStoredUser } from "../lib/auth";
import { posDb, type OfflineTransactionRecord } from "../lib/db";
import { formatDateTime, formatIDR } from "../lib/format";
import type { SyncTransaction } from "../lib/types";

const columnHelper = createColumnHelper<SyncTransaction>();

export function TransactionsPage() {
  const user = getStoredUser();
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
      customer: o.payload.customer || "Walk-in Customer",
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

  const columns = useMemo(
    () => [
      columnHelper.accessor("created_at", {
        header: "Waktu",
        cell: (info) => <span className="text-xs">{formatDateTime(info.getValue())}</span>,
      }),
      columnHelper.accessor("erpnext_invoice_name", {
        header: "ERPNext Sales Invoice",
        cell: (info) => (
          <span className="font-mono text-xs font-semibold text-slate-800">
            {info.getValue() || "— (Belum Sync)"}
          </span>
        ),
      }),
      columnHelper.accessor("customer", {
        header: "Pelanggan",
        cell: (info) => <span className="text-xs">{info.getValue()}</span>,
      }),
      columnHelper.accessor("cashier_name", {
        header: "Kasir",
        cell: (info) => <span className="text-xs text-slate-600">{info.getValue()}</span>,
      }),
      columnHelper.accessor("payment_method", {
        header: "Bayar",
        cell: (info) => (
          <span className="text-xs px-2 py-0.5 rounded bg-slate-100 font-medium">
            {info.getValue()}
          </span>
        ),
      }),
      columnHelper.accessor("grand_total", {
        header: "Total",
        cell: (info) => (
          <span className="text-xs font-semibold">{formatIDR(info.getValue())}</span>
        ),
      }),
      columnHelper.accessor("sync_status", {
        header: "Status Sync",
        cell: (info) => {
          const v = info.getValue();
          const cls =
            v === "SYNCED"
              ? "bg-emerald-100 text-emerald-800"
              : v === "OFFLINE_PENDING"
              ? "bg-amber-100 text-amber-800"
              : "bg-red-100 text-red-700";
          return (
            <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${cls}`}>
              {v}
            </span>
          );
        },
      }),
      columnHelper.display({
        id: "actions",
        header: "Struk",
        cell: ({ row }) => (
          <button
            type="button"
            onClick={() => setSelectedTx(row.original)}
            className="inline-flex items-center gap-1 text-xs text-emerald-700 hover:underline font-medium cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            Lihat
          </button>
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
          `"${t.created_at}","${t.erpnext_invoice_name ?? ""}","${t.customer}","${t.cashier_name}","${t.payment_method}",${t.grand_total},"${t.sync_status}"`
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
    <div className="p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Riwayat Transaksi POS</h1>
          <p className="text-xs text-slate-500">
            {user?.role === "sys_admin"
              ? "Menampilkan seluruh transaksi toko & status sinkronisasi ke Sales Invoice ERPNext"
              : "Menampilkan riwayat transaksi shift Anda"}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={globalFilter}
              onChange={(e) => setGlobalFilter(e.target.value)}
              placeholder="Cari invoice / pelanggan..."
              className="pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
            />
          </div>
          {user?.role === "sys_admin" && (
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          )}
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id}>
                  {hg.headers.map((header) => (
                    <th
                      key={header.id}
                      onClick={header.column.getToggleSortingHandler()}
                      className="px-4 py-3 font-semibold cursor-pointer select-none"
                    >
                      {flexRender(header.column.columnDef.header, header.getContext())}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody className="divide-y divide-slate-100">
              {table.getRowModel().rows.length === 0 ? (
                <tr>
                  <td colSpan={columns.length} className="px-4 py-10 text-center text-xs text-slate-400">
                    Belum ada transaksi POS. Lakukan checkout di menu Kasir POS.
                  </td>
                </tr>
              ) : (
                table.getRowModel().rows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50">
                    {row.getVisibleCells().map((cell) => (
                      <td key={cell.id} className="px-4 py-3">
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

      <ReceiptModal transaction={selectedTx} onClose={() => setSelectedTx(null)} />
    </div>
  );
}
